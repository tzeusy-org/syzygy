import type {
  Cap1ChainState,
  Cap1RenderingTier,
  CityBuilding,
  CityDistrict,
  FreshnessState,
  NormalizedWorkState,
  RenderedProposal,
  SiblingSurfaceState,
  UnknownReason,
} from './types.js';
import { classifyChainState, type ChainStateCategory } from './work-overlay.js';

/**
 * REQ-orrery-map-surface-009 S1 & S2 (RFC6-17, RFC6-22, RFC9-42, RFC9-43, RFC9-44):
 * - Epistemic invariance across semantic zoom / LOD levels
 * - Complete RFC6-22 / RFC9-43 aggregate composition tuple (primary-only Unknown reasons
 *   separated from secondary annotations, all 6 RFC2-25 tiers, all 3 sibling states,
 *   freshness, challenge-pending, member normalized & chain work states, per-zoom
 *   legended Unknown fraction, keeping RFC9-46 scene-level edge/layout fields at scene scope)
 * - Permanent unmapped district with explicit path-derived disclaimer & drafting/rule routes.
 */

export type SemanticZoomLevel = 'portfolio' | 'city' | 'district' | 'parcel';

export interface MemberAggregateInput {
  readonly building: CityBuilding;
  readonly renderingTier: Cap1RenderingTier;
  readonly secondaryUnknownAnnotations?: readonly UnknownReason[];
  readonly siblingState?: SiblingSurfaceState | null;
  readonly challengePending?: boolean;
  readonly admittedChallenge?: boolean;
  readonly normalizedWorkState?: NormalizedWorkState | null;
  readonly reconciliationChainState?: Cap1ChainState | null;
}

export interface SemanticZoomAggregate {
  readonly districtId: string;
  readonly districtLabel: string;
  readonly zoomLevel: SemanticZoomLevel;
  readonly collapsed: boolean;
  readonly collapsedLabel: string | null;
  readonly collapsedGeometryKind: 'expanded-members' | 'unknown-aggregate-plate' | 'mixed-aggregate-plate' | 'wireframe-proposed-aggregate';
  readonly rendersSolidForUnknownOrProposed: false;
  readonly fabricatesUncapturedInteriors: false;
  readonly totalMembers: number;
  readonly expandableMemberIds: readonly string[];
  readonly proposedCount: number;
  readonly proposedWireframeLabel: string | null;
  /** RFC6-22 / RFC9-43 complete composition tuple: */
  readonly epistemicCounts: {
    readonly observed: number;
    readonly inferred: number;
    readonly unknown: number;
  };
  /** Per-Unknown-reason counts strictly over PRIMARY reasons only (RFC6-17 / RFC6-22). */
  readonly unknownByPrimaryReason: Readonly<Record<string, number>>;
  /** Secondary Unknown annotations disclosed separately and NEVER folded into primary counts. */
  readonly secondaryUnknownAnnotations: Readonly<Record<string, number>>;
  /** All six closed RFC2-25 rendering tiers. */
  readonly byRenderingTier: Readonly<Record<Cap1RenderingTier, number>>;
  /** All three sibling surface states. */
  readonly bySiblingState: Readonly<Record<SiblingSurfaceState, number>>;
  readonly byFreshness: Readonly<Record<FreshnessState, number>>;
  readonly challengePendingCount: number;
  readonly admittedChallengeCount: number;
  readonly memberNormalizedWorkCounts: Readonly<Record<NormalizedWorkState, number>>;
  readonly memberChainStateCounts: Readonly<Record<ChainStateCategory, number>>;
  /** Per-zoom legended Unknown fraction on measured channels (0..1). */
  readonly unknownFractionOnMeasuredChannels: number;
  readonly unknownFractionLegend: string;
  /** Explicitly separates RFC9-46 scene-level edge/layout fields from entity aggregate tuples. */
  readonly sceneScopeFieldsExcluded: true;
}

export function buildSemanticZoomAggregate(
  district: CityDistrict,
  members: readonly MemberAggregateInput[],
  zoomLevel: SemanticZoomLevel,
  activeProposal?: RenderedProposal | null,
): SemanticZoomAggregate {
  const collapsed = zoomLevel === 'portfolio' || zoomLevel === 'city';
  const epistemicCounts = { observed: 0, inferred: 0, unknown: 0 };
  const unknownByPrimaryReason: Record<string, number> = {};
  const secondaryUnknownAnnotations: Record<string, number> = {};
  const byRenderingTier: Record<Cap1RenderingTier, number> = {
    'gate-backed': 0,
    'report-fact': 0,
    'asserted-by-worker': 0,
    'reduced-fidelity': 0,
    'declared-only': 0,
    suspended: 0,
  };
  const bySiblingState: Record<SiblingSurfaceState, number> = {
    'dismissed-by-decision': 0,
    'unadopted-draft': 0,
    'editorial-draft': 0,
  };
  const byFreshness: Record<FreshnessState, number> = {
    fresh: 0,
    stale: 0,
    broken: 0,
    superseded: 0,
  };
  const memberNormalizedWorkCounts: Record<NormalizedWorkState, number> = {
    'in-progress': 0,
    merged: 0,
    'closed-unmerged': 0,
    'state-undetermined': 0,
  };
  const memberChainStateCounts: Record<ChainStateCategory, number> = {
    merged: 0,
    'reconciliation-pending': 0,
    reconciled: 0,
    unsatisfied: 0,
    'contradiction-raised': 0,
    unknown: 0,
  };

  let challengePendingCount = 0;
  let admittedChallengeCount = 0;
  let measuredUnknownCount = 0;

  for (const m of members) {
    const isSuspended = m.admittedChallenge === true;
    const effectiveEpistemic = isSuspended ? 'unknown' : m.building.epistemicLabel;
    epistemicCounts[effectiveEpistemic] += 1;

    if (effectiveEpistemic === 'unknown') {
      const primary: UnknownReason = isSuspended
        ? 'challenge-suspended'
        : m.building.unknownReason ?? 'missing-evidence';
      unknownByPrimaryReason[primary] = (unknownByPrimaryReason[primary] ?? 0) + 1;
    }
    for (const sec of m.secondaryUnknownAnnotations ?? []) {
      secondaryUnknownAnnotations[sec] = (secondaryUnknownAnnotations[sec] ?? 0) + 1;
    }

    const effectiveTier: Cap1RenderingTier = isSuspended ? 'suspended' : m.renderingTier;
    byRenderingTier[effectiveTier] += 1;

    if (m.siblingState) {
      bySiblingState[m.siblingState] += 1;
    }
    byFreshness[m.building.freshness] += 1;

    if (m.challengePending) challengePendingCount += 1;
    if (m.admittedChallenge) admittedChallengeCount += 1;
    if (m.normalizedWorkState) memberNormalizedWorkCounts[m.normalizedWorkState] += 1;
    if (m.reconciliationChainState) {
      const cat = classifyChainState(m.reconciliationChainState);
      memberChainStateCounts[cat] += 1;
    }

    if (effectiveEpistemic === 'unknown' || m.building.heightUnknown || m.building.colorUnknown) {
      measuredUnknownCount += 1;
    }
  }

  const proposedInDistrict = (activeProposal?.hollowBuildings ?? []).filter(
    (h) => h.status === 'placed' && h.districtId === district.id,
  );
  const proposedCount = proposedInDistrict.length;
  const totalMembers = members.length;
  const unknownFraction = totalMembers === 0 ? 0 : Math.round((measuredUnknownCount / totalMembers) * 10000) / 10000;

  let collapsedGeometryKind: SemanticZoomAggregate['collapsedGeometryKind'] = 'expanded-members';
  let collapsedLabel: string | null = null;
  if (collapsed) {
    if (totalMembers === 0 && proposedCount > 0) {
      collapsedGeometryKind = 'wireframe-proposed-aggregate';
      collapsedLabel = `Proposed wireframe ×${proposedCount}`;
    } else if (totalMembers > 0 && epistemicCounts.unknown === totalMembers) {
      collapsedGeometryKind = 'unknown-aggregate-plate';
      collapsedLabel = `Unknown ×${epistemicCounts.unknown}`;
    } else if (epistemicCounts.unknown > 0) {
      collapsedGeometryKind = 'mixed-aggregate-plate';
      collapsedLabel = `${district.label} (${totalMembers} · Unknown ×${epistemicCounts.unknown})`;
    } else {
      collapsedGeometryKind = 'mixed-aggregate-plate';
      collapsedLabel = `${district.label} (${totalMembers})`;
    }
  }

  return {
    districtId: district.id,
    districtLabel: district.label,
    zoomLevel,
    collapsed,
    collapsedLabel,
    collapsedGeometryKind,
    rendersSolidForUnknownOrProposed: false,
    fabricatesUncapturedInteriors: false,
    totalMembers,
    expandableMemberIds: members.map((m) => m.building.id),
    proposedCount,
    proposedWireframeLabel: proposedCount > 0 ? `Proposed wireframe ×${proposedCount}` : null,
    epistemicCounts,
    unknownByPrimaryReason,
    secondaryUnknownAnnotations,
    byRenderingTier,
    bySiblingState,
    byFreshness,
    challengePendingCount,
    admittedChallengeCount,
    memberNormalizedWorkCounts,
    memberChainStateCounts,
    unknownFractionOnMeasuredChannels: unknownFraction,
    unknownFractionLegend: `${Math.round(unknownFraction * 100)}% Unknown on measured channels (${measuredUnknownCount}/${totalMembers}) at zoom=${zoomLevel}`,
    sceneScopeFieldsExcluded: true,
  };
}
