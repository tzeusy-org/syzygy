import { sha256Hex } from './hash.js';
import type {
  CityAggregates,
  CityBuilding,
  CityDistrict,
  CityProjection,
  CityTableRow,
  FreshnessState,
  ResourceKind,
} from './types.js';

/**
 * Closed 4-scene-class declared narrowing catalog (`RFC9-49`, `RFC6-16`),
 * non-truth-bearing personal interaction highlights (`RFC9-51`, `RFC6-3`),
 * and V0 zero ambient motion policy (`RFC9-50`) — `REQ-orrery-map-surface-014`.
 *
 * 100% browser-pure.
 */

export const CLOSED_NARROWING_CATALOG = {
  'home-geography': ['capability-district-subset', 'hierarchy-depth-cap'] as const,
  'multi-topology-analytical': [
    'capability-district-subset',
    'top-k-ranked-parcels-with-remainder-aggregate',
    'resource-kind-filter',
  ] as const,
  portfolio: ['workspace-project-subset', 'project-aggregate-only'] as const,
  'historical-timeline-diff': [
    'declared-commit-range',
    'declared-commit-stride',
    'diff-changed-only-focus',
  ] as const,
} as const;

export type SceneClassId = keyof typeof CLOSED_NARROWING_CATALOG;
export type DeclaredNarrowingKind = (typeof CLOSED_NARROWING_CATALOG)[SceneClassId][number];

const VALID_RESOURCE_KINDS = new Set<string>(['code', 'doc', 'spec', 'ontology', 'config', 'test', 'vault']);

export interface NarrowingRequest {
  readonly sceneClass: SceneClassId;
  readonly narrowingKind: string;
  readonly capabilityIds?: readonly string[];
  readonly maxDepth?: number;
  readonly topK?: number;
  readonly resourceKinds?: readonly ResourceKind[];
  readonly projectIds?: readonly string[];
  readonly fromCommit?: number;
  readonly toCommit?: number;
  readonly stride?: number;
  /** Prohibited flags checked fail-closed per RFC9-49. */
  readonly deviceImprovised?: boolean;
  readonly silentDecimation?: boolean;
  readonly silentCommitDownsampling?: boolean;
  readonly stripEpistemicCarriers?: boolean;
}

export interface DeclaredNarrowingEnvelope {
  readonly sceneClass: SceneClassId;
  readonly narrowingKind: DeclaredNarrowingKind;
  readonly params: Readonly<Record<string, unknown>>;
  readonly retainedCount: number;
  readonly omittedCount: number;
  readonly envelopeDisclosure: string;
  readonly preservesDeclaredDependencyEdges: true;
  readonly preservesEpistemicCarriers: true;
  readonly preservesUnmappedDistrict: true;
  readonly deviceImprovised: false;
}

export type NarrowingValidationResult =
  | { readonly ok: true; readonly sceneClass: SceneClassId; readonly narrowingKind: DeclaredNarrowingKind }
  | {
      readonly ok: false;
      readonly code:
        | 'rfc9-49-unknown-scene-class'
        | 'rfc9-49-undeclared-narrowing-refused'
        | 'rfc9-49-device-improvisation-forbidden'
        | 'rfc9-49-silent-degradation-forbidden'
        | 'rfc9-49-invalid-narrowing-params';
      readonly reason: string;
    };

/**
 * Validates that any responsiveness narrowing belongs strictly to the closed
 * 4-scene-class RFC9-49 catalog, carries valid parameters for every narrowing kind,
 * and never uses device-improvised degradation, silent geometry decimation,
 * silent commit downsampling, or carrier stripping.
 */
export function validateDeclaredNarrowing(request: NarrowingRequest): NarrowingValidationResult {
  if (!(request.sceneClass in CLOSED_NARROWING_CATALOG)) {
    return {
      ok: false,
      code: 'rfc9-49-unknown-scene-class',
      reason: `RFC9-49 fail-closed: unknown scene class "${String(request.sceneClass)}".`,
    };
  }
  if (request.deviceImprovised === true) {
    return {
      ok: false,
      code: 'rfc9-49-device-improvisation-forbidden',
      reason: 'RFC9-49 fail-closed: narrowing scope may never be improvised from device capability at render time.',
    };
  }
  if (
    request.silentDecimation === true ||
    request.silentCommitDownsampling === true ||
    request.stripEpistemicCarriers === true
  ) {
    return {
      ok: false,
      code: 'rfc9-49-silent-degradation-forbidden',
      reason: 'RFC9-49 fail-closed: silent geometry decimation, silent commit downsampling, and epistemic carrier stripping are forbidden.',
    };
  }
  const allowed: readonly string[] = CLOSED_NARROWING_CATALOG[request.sceneClass];
  if (!allowed.includes(request.narrowingKind)) {
    return {
      ok: false,
      code: 'rfc9-49-undeclared-narrowing-refused',
      reason: `RFC9-49 fail-closed: narrowing "${request.narrowingKind}" is not declared in closed catalog for scene class "${request.sceneClass}" (allowed: ${allowed.join(', ')}).`,
    };
  }

  const kind = request.narrowingKind as DeclaredNarrowingKind;
  if (kind === 'capability-district-subset' && (!Array.isArray(request.capabilityIds) || request.capabilityIds.length === 0)) {
    return {
      ok: false,
      code: 'rfc9-49-invalid-narrowing-params',
      reason: 'capability-district-subset requires a non-empty capabilityIds[] list.',
    };
  }
  if (kind === 'hierarchy-depth-cap' && (!Number.isInteger(request.maxDepth) || (request.maxDepth ?? 0) < 1)) {
    return {
      ok: false,
      code: 'rfc9-49-invalid-narrowing-params',
      reason: 'hierarchy-depth-cap requires an integer maxDepth >= 1.',
    };
  }
  if (kind === 'top-k-ranked-parcels-with-remainder-aggregate' && (!Number.isInteger(request.topK) || (request.topK ?? 0) < 1)) {
    return {
      ok: false,
      code: 'rfc9-49-invalid-narrowing-params',
      reason: 'top-k-ranked-parcels-with-remainder-aggregate requires an integer topK >= 1.',
    };
  }
  if (kind === 'resource-kind-filter') {
    if (
      !Array.isArray(request.resourceKinds) ||
      request.resourceKinds.length === 0 ||
      request.resourceKinds.some((k) => !VALID_RESOURCE_KINDS.has(k))
    ) {
      return {
        ok: false,
        code: 'rfc9-49-invalid-narrowing-params',
        reason: 'resource-kind-filter requires a non-empty resourceKinds[] list of valid ResourceKind values.',
      };
    }
  }
  if (kind === 'workspace-project-subset' && (!Array.isArray(request.projectIds) || request.projectIds.length === 0)) {
    return {
      ok: false,
      code: 'rfc9-49-invalid-narrowing-params',
      reason: 'workspace-project-subset requires a non-empty projectIds[] list.',
    };
  }
  if (kind === 'declared-commit-range') {
    const from = request.fromCommit;
    const to = request.toCommit;
    if (!Number.isInteger(from) || !Number.isInteger(to) || (from ?? 0) < 1 || (to ?? 0) < (from ?? 1)) {
      return {
        ok: false,
        code: 'rfc9-49-invalid-narrowing-params',
        reason: 'declared-commit-range requires integer fromCommit >= 1 and toCommit >= fromCommit.',
      };
    }
  }
  if (kind === 'declared-commit-stride') {
    if (!Number.isInteger(request.stride) || (request.stride ?? 0) < 1) {
      return {
        ok: false,
        code: 'rfc9-49-invalid-narrowing-params',
        reason: 'declared-commit-stride requires integer stride >= 1.',
      };
    }
  }

  return { ok: true, sceneClass: request.sceneClass, narrowingKind: kind };
}

export interface RemainderAggregateSummary {
  readonly count: number;
  readonly observedCount: number;
  readonly inferredCount: number;
  readonly unknownCount: number;
  readonly byRenderingTier: Readonly<Record<string, number>>;
  readonly primaryUnknownReasons: Readonly<Record<string, number>>;
  readonly byFreshness: Readonly<Record<FreshnessState, number>>;
  readonly challengePendingCount: number;
  readonly memberBuildingIds: readonly string[];
}

export interface NarrowedProjectionResult {
  readonly ok: true;
  readonly projection: CityProjection;
  readonly envelope: DeclaredNarrowingEnvelope;
  readonly remainderAggregate: RemainderAggregateSummary | null;
}

export type ApplyNarrowingResult =
  | NarrowedProjectionResult
  | { readonly ok: false; readonly code: string; readonly reason: string };

function recomputeNarrowedAggregates(
  base: CityAggregates,
  districts: readonly CityDistrict[],
  buildings: readonly CityBuilding[],
): CityAggregates {
  let observedBuildings = 0;
  let unknownBuildings = 0;
  let docBuildings = 0;
  let vaultBuildings = 0;
  let vaultCollapsedFiles = 0;
  let unmappedBuildings = 0;
  let unmappedNonCodeResources = 0;
  let sharedBuildings = 0;
  let contradictedBuildings = 0;
  const unknownByPrimaryReason: Record<string, number> = {};

  for (const b of buildings) {
    if (b.epistemicLabel === 'observed') observedBuildings += 1;
    else if (b.epistemicLabel === 'unknown') {
      unknownBuildings += 1;
      if (b.unknownReason) {
        unknownByPrimaryReason[b.unknownReason] = (unknownByPrimaryReason[b.unknownReason] ?? 0) + 1;
      }
    }
    if (b.resourceKind === 'doc' || b.resourceKind === 'spec' || b.resourceKind === 'ontology') {
      docBuildings += 1;
      if (b.unmappedResource) unmappedNonCodeResources += 1;
    }
    if (b.resourceKind === 'vault') {
      vaultBuildings += 1;
      vaultCollapsedFiles += b.vaultMemberCount ?? 0;
    }
    if (b.placementKind === 'unmapped-path-derived') unmappedBuildings += 1;
    if (b.placementKind === 'shared-infrastructure') sharedBuildings += 1;
    if (b.placementKind === 'unknown-placed-contradiction') contradictedBuildings += 1;
  }
  const vacantCapabilities = districts.filter((d) => d.vacantSpec).length;
  return {
    ...base,
    totalBuildings: buildings.length,
    observedBuildings,
    unknownBuildings,
    docBuildings,
    vaultBuildings,
    vaultCollapsedFiles,
    unmappedBuildings,
    unmappedNonCodeResources,
    sharedBuildings,
    contradictedBuildings,
    vacantCapabilities,
    unknownByPrimaryReason,
  };
}

/**
 * Applies a validated declared RFC9-49 narrowing scope to a `CityProjection`,
 * emitting an identical narrowed projection + `RFC6-16` envelope for 3D, tabular,
 * and machine views while preserving `declared-dependency` edges (RFC9-9(a)),
 * epistemic carriers (RFC9-49), and the unmapped district (RFC9-44), and
 * recomputing aggregates & digest so internal counts never contradict rendered parcels.
 */
export function applyDeclaredNarrowingToProjection(
  projection: CityProjection,
  request: NarrowingRequest,
): ApplyNarrowingResult {
  const checked = validateDeclaredNarrowing(request);
  if (!checked.ok) return checked;

  const expectedSceneClass: SceneClassId = projection.isHomeGeography
    ? 'home-geography'
    : 'multi-topology-analytical';
  if (checked.sceneClass !== expectedSceneClass) {
    return {
      ok: false,
      code: 'rfc9-49-undeclared-narrowing-refused',
      reason: `RFC9-49 fail-closed: projection scene class is "${expectedSceneClass}", not "${checked.sceneClass}".`,
    };
  }

  let keptDistricts: readonly CityDistrict[] = projection.districts;
  let keptBuildings: readonly CityBuilding[] = projection.buildings;
  let remainderAggregate: RemainderAggregateSummary | null = null;
  let districtSummaryRows: CityTableRow[] | null = null;
  const params: Record<string, unknown> = {};

  if (checked.narrowingKind === 'capability-district-subset') {
    const allowedCaps = new Set(request.capabilityIds ?? []);
    params.capabilityIds = [...allowedCaps].sort();
    // Always preserve unmapped district (RFC9-44) alongside declared capability subset!
    keptDistricts = projection.districts.filter(
      (d) =>
        d.kind === 'unmapped' ||
        (d.capabilityId !== null && allowedCaps.has(d.capabilityId)),
    );
    const keptDistrictIds = new Set(keptDistricts.map((d) => d.id));
    keptBuildings = projection.buildings.filter((b) => keptDistrictIds.has(b.districtId));
  } else if (checked.narrowingKind === 'hierarchy-depth-cap') {
    const maxDepth = request.maxDepth!;
    params.maxDepth = maxDepth;
    // Depth 1 caps to district-level summary while preserving co-equal district summary rows in tabular view (RFC9-46)!
    if (maxDepth === 1) {
      keptBuildings = [];
      districtSummaryRows = keptDistricts.map((d) => {
        const isUnknownDistrict =
          d.kind === 'unmapped' ||
          d.kind === 'placement-undeclared' ||
          d.kind === 'contradiction' ||
          (d.vacantSpec && !d.earnedEmpty) ||
          (d.buildingCount > 0 && d.observedCount === 0 && d.unknownCount > 0);
        return {
          buildingId: d.id,
          path: d.label,
          districtLabel: d.label,
          resourceKind: 'spec',
          placementKind: d.kind === 'unmapped' ? 'unmapped-path-derived' : d.vacantSpec ? 'vacant-capability-lot' : 'capability-home',
          mappingSource: d.kind === 'unmapped' ? 'unmapped' : 'declared-map',
          epistemicLabel: isUnknownDistrict ? 'unknown' : 'observed',
          unknownReason: isUnknownDistrict ? (d.vacantSpec && !d.earnedEmpty ? 'mapping-coverage-absent' : 'missing-declaration') : null,
          unknownLabel: isUnknownDistrict ? 'Unknown' : null,
          freshness: projection.evaluation.freshness,
          lineCount: null,
          commitCount: null,
          hasPairedTest: null,
          testLinkage: 'unknown',
          vaultMemberCount: d.buildingCount,
          heightMetric: `District aggregate (${d.buildingCount} parcels)`,
          colorBand: `District aggregate (${d.buildingCount} parcels)`,
        };
      });
    }
  } else if (checked.narrowingKind === 'top-k-ranked-parcels-with-remainder-aggregate') {
    const topK = request.topK!;
    params.topK = topK;
    const ranked = [...projection.buildings].sort(
      (a, b) => (b.lineCount ?? -1) - (a.lineCount ?? -1) || (a.path < b.path ? -1 : 1),
    );
    keptBuildings = ranked.slice(0, topK);
    const remainder = ranked.slice(topK);
    if (remainder.length > 0) {
      const byRenderingTier: Record<string, number> = {};
      const primaryUnknownReasons: Record<string, number> = {};
      const byFreshness: Record<FreshnessState, number> = { fresh: 0, stale: 0, broken: 0, superseded: 0 };
      let challengePendingCount = 0;
      for (const b of remainder) {
        if (b.renderingTier) {
          byRenderingTier[b.renderingTier] = (byRenderingTier[b.renderingTier] ?? 0) + 1;
        }
        if (b.unknownReason) {
          primaryUnknownReasons[b.unknownReason] = (primaryUnknownReasons[b.unknownReason] ?? 0) + 1;
        }
        byFreshness[b.freshness] = (byFreshness[b.freshness] ?? 0) + 1;
        if (b.renderingTier === 'suspended') challengePendingCount += 1;
      }
      remainderAggregate = {
        count: remainder.length,
        observedCount: remainder.filter((b) => b.epistemicLabel === 'observed').length,
        inferredCount: remainder.filter((b) => b.epistemicLabel === 'inferred').length,
        unknownCount: remainder.filter((b) => b.epistemicLabel === 'unknown').length,
        byRenderingTier,
        primaryUnknownReasons,
        byFreshness,
        challengePendingCount,
        memberBuildingIds: remainder.map((b) => b.id),
      };
    }
    const usedDistrictIds = new Set(keptBuildings.map((b) => b.districtId));
    keptDistricts = projection.districts.filter((d) => d.kind === 'unmapped' || usedDistrictIds.has(d.id));
  } else if (checked.narrowingKind === 'resource-kind-filter') {
    const allowedKinds = new Set(request.resourceKinds ?? []);
    params.resourceKinds = [...allowedKinds].sort();
    keptBuildings = projection.buildings.filter(
      (b) => allowedKinds.has(b.resourceKind) || b.placementKind === 'unmapped-path-derived',
    );
    const usedDistrictIds = new Set(keptBuildings.map((b) => b.districtId));
    keptDistricts = projection.districts.filter((d) => d.kind === 'unmapped' || usedDistrictIds.has(d.id));
  }

  const keptDistrictIds = new Set(keptDistricts.map((d) => d.id));
  const keptBuildingIds = new Set(keptBuildings.map((b) => b.id));
  // RFC9-9(a): NEVER drop declared-dependency edges wherever both rendered districts remain visible!
  const keptEdges = projection.edges.filter((e) => {
    if (e.relation === 'declared-dependency') {
      return keptDistrictIds.has(e.fromId) && keptDistrictIds.has(e.toId);
    }
    return (
      (keptBuildingIds.has(e.fromId) || keptDistrictIds.has(e.fromId)) &&
      (keptBuildingIds.has(e.toId) || keptDistrictIds.has(e.toId))
    );
  });
  const keptTableRows: readonly CityTableRow[] =
    districtSummaryRows ?? projection.tableRows.filter((r) => keptBuildingIds.has(r.buildingId));

  const omittedCount = Math.max(0, projection.buildings.length - keptBuildings.length);
  const retainedCount = keptBuildings.length;
  const envelope: DeclaredNarrowingEnvelope = {
    sceneClass: checked.sceneClass,
    narrowingKind: checked.narrowingKind,
    params,
    retainedCount,
    omittedCount,
    envelopeDisclosure: `Declared RFC9-49 narrowing (${checked.sceneClass} :: ${checked.narrowingKind}): retaining ${retainedCount}/${projection.buildings.length} parcel(s), ${omittedCount} omitted${remainderAggregate ? ` (${remainderAggregate.count} in remainder aggregate)` : ''}; declared-dependency edges & epistemic carriers preserved (RFC6-16).`,
    preservesDeclaredDependencyEdges: true,
    preservesEpistemicCarriers: true,
    preservesUnmappedDistrict: true,
    deviceImprovised: false,
  };

  const nextAggregates = recomputeNarrowedAggregates(projection.aggregates, keptDistricts, keptBuildings);
  const nextDigest = sha256Hex(
    JSON.stringify({
      baseDigest: projection.projectionDigest,
      narrowing: envelope,
      buildingIds: keptBuildings.map((b) => b.id),
      districtIds: keptDistricts.map((d) => d.id),
    }),
  );

  return {
    ok: true,
    projection: {
      ...projection,
      districts: keptDistricts,
      buildings: keptBuildings,
      edges: keptEdges,
      tableRows: keptTableRows,
      aggregates: nextAggregates,
      projectionDigest: nextDigest,
    },
    envelope,
    remainderAggregate,
  };
}

export interface CrossSurfaceHighlight {
  readonly sourceSurface: 'polaris' | 'trajectory' | 'map';
  readonly entityId: string;
  readonly label?: string;
}

export interface PersonalHighlightState {
  readonly legendLabel: 'Personal interaction highlight (non-truth-bearing; RFC9-51 / RFC6-3)';
  readonly altersTruthEncodings: false;
  readonly altersEpistemicLabels: false;
  readonly altersFreshness: false;
  readonly altersCounts: false;
  readonly synchronizedAcrossSurfaces: true;
  readonly searchQuery: string;
  readonly selectedEntityIds: readonly string[];
  readonly searchMatchBuildingIds: readonly string[];
  readonly crossSurfaceHighlights: readonly CrossSurfaceHighlight[];
  readonly highlightedBuildingIds: readonly string[];
  readonly highlightedDistrictIds: readonly string[];
}

/**
 * Evaluates selection, multi-match search hits, and RFC6-3 cross-surface highlights
 * (from Polaris or Trajectory) strictly as legended non-truth-bearing personal interaction
 * state (`RFC9-51`, `REQ-orrery-map-surface-014 S3`), altering zero epistemic labels,
 * freshness states, or counts.
 */
export function evaluatePersonalHighlightState(
  projection: CityProjection,
  input: {
    readonly selectedEntityIds?: readonly string[];
    readonly searchQuery?: string;
    readonly crossSurfaceHighlights?: readonly CrossSurfaceHighlight[];
  },
): PersonalHighlightState {
  const query = (input.searchQuery ?? '').trim().toLowerCase();
  const selectedEntityIds = [...new Set((input.selectedEntityIds ?? []).filter(Boolean))];
  const crossSurfaceHighlights = [...(input.crossSurfaceHighlights ?? [])];

  const searchMatchBuildingIds: string[] = [];
  if (query.length > 0) {
    for (const b of projection.buildings) {
      const hay = `${b.path} ${b.label} ${b.districtLabel} ${b.capabilityIds.join(' ')} ${b.id}`.toLowerCase();
      if (hay.includes(query)) {
        searchMatchBuildingIds.push(b.id);
      }
    }
  }

  const buildingIdSet = new Set(projection.buildings.map((b) => b.id));
  const districtIdSet = new Set(projection.districts.map((d) => d.id));
  const districtByCapId = new Map<string, string>();
  for (const d of projection.districts) {
    if (d.capabilityId) districtByCapId.set(d.capabilityId, d.id);
  }

  const highlightedBuildings = new Set<string>(searchMatchBuildingIds);
  const highlightedDistricts = new Set<string>();

  const registerId = (entityId: string) => {
    if (buildingIdSet.has(entityId)) {
      highlightedBuildings.add(entityId);
    } else if (districtIdSet.has(entityId)) {
      highlightedDistricts.add(entityId);
    } else if (districtByCapId.has(entityId)) {
      highlightedDistricts.add(districtByCapId.get(entityId)!);
    }
  };

  for (const id of selectedEntityIds) registerId(id);
  for (const h of crossSurfaceHighlights) registerId(h.entityId);

  return {
    legendLabel: 'Personal interaction highlight (non-truth-bearing; RFC9-51 / RFC6-3)',
    altersTruthEncodings: false,
    altersEpistemicLabels: false,
    altersFreshness: false,
    altersCounts: false,
    synchronizedAcrossSurfaces: true,
    searchQuery: input.searchQuery ?? '',
    selectedEntityIds,
    searchMatchBuildingIds,
    crossSurfaceHighlights,
    highlightedBuildingIds: [...highlightedBuildings].sort(),
    highlightedDistrictIds: [...highlightedDistricts].sort(),
  };
}

export interface IdleMotionPolicyInput {
  readonly activeStoryFlow: boolean;
  readonly userHistoricalPlayback: boolean;
  readonly labelledTransitionActive: boolean;
  readonly cameraMoving: boolean;
  readonly ambientAnimationsRunning: number;
  readonly prefersReducedMotion: boolean;
}

export type IdleMotionPolicyDecision =
  | {
      readonly ok: true;
      readonly isIdle: boolean;
      readonly ambientMotionAllowed: false;
      readonly activeMotionCount: number;
      readonly steppingMode: 'discrete' | 'standard';
    }
  | {
      readonly ok: false;
      readonly code: 'rfc9-50-ambient-motion-forbidden';
      readonly reason: string;
    };

/**
 * Enforces RFC9-50 V0 motion discipline: zero ambient motion at V0; an idle city
 * (no active story flow, user playback, labelled transition, or camera motion) MUST
 * have zero running animations.
 */
export function evaluateIdleMotionPolicy(input: IdleMotionPolicyInput): IdleMotionPolicyDecision {
  if (input.ambientAnimationsRunning > 0) {
    return {
      ok: false,
      code: 'rfc9-50-ambient-motion-forbidden',
      reason: `RFC9-50 fail-closed: ${input.ambientAnimationsRunning} ambient animation(s) running; zero ambient motion is permitted at V0.`,
    };
  }
  const isIdle =
    !input.activeStoryFlow &&
    !input.userHistoricalPlayback &&
    !input.labelledTransitionActive &&
    !input.cameraMoving;
  const activeMotionCount = [
    input.activeStoryFlow,
    input.userHistoricalPlayback,
    input.labelledTransitionActive,
    input.cameraMoving,
  ].filter(Boolean).length;

  return {
    ok: true,
    isIdle,
    ambientMotionAllowed: false,
    activeMotionCount: isIdle ? 0 : activeMotionCount,
    steppingMode: input.prefersReducedMotion ? 'discrete' : 'standard',
  };
}
