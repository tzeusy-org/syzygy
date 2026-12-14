import type {
  Cap1ChainState,
  Cap1ExplanationFactSet,
  Cap1RenderingTier,
  CityBuilding,
  CityProjection,
  OrrerySnapshot,
  UnknownReason,
} from './types.js';
import { requireRegisteredChannel } from './registry.js';

/**
 * RFC6-18 / RFC6-19 / RFC9-3 / RFC9-26 / RFC9-30:
 * - "Why this answer?" produces the exact shared Cap1 ExplanationFactSet with
 *   ONLY the closed RFC6-19 explanation classes (zero surface/lens-specific fields).
 * - "explain this encoding" is a strictly separate surface-local affordance resolving
 *   `.syzygy/map/**` channel registry provenance and underlying drawer metrics.
 */

export const WHY_THIS_ANSWER_LABEL = 'Why this answer?' as const;
export const EXPLAIN_THIS_ENCODING_LABEL = 'explain this encoding' as const;

export type ClosedScenarioContext = 'base' | 'proposed' | 'historical';

export interface WhyThisAnswerDrawerResponse {
  readonly drawerName: typeof WHY_THIS_ANSWER_LABEL;
  readonly factSet: Cap1ExplanationFactSet;
}

export interface SurfaceLocalEncodingExplanation {
  readonly affordanceName: typeof EXPLAIN_THIS_ENCODING_LABEL;
  readonly buildingId: string;
  readonly mapConfigArtifact: string;
  readonly viewId: string;
  readonly lensId: string | null;
  readonly heightChannel: {
    readonly id: string;
    readonly unit: string;
    readonly window: string | null;
    readonly adoptionRef: string;
    readonly underlyingDrawerMetric: string;
    readonly reason: string;
  };
  readonly colorChannel: {
    readonly id: string;
    readonly unit: string;
    readonly window: string | null;
    readonly adoptionRef: string;
    readonly underlyingDrawerMetric: string;
    readonly reason: string;
  };
  readonly proximityChannel: {
    readonly id: string;
    readonly unit: string;
    readonly adoptionRef: string;
    readonly underlyingDrawerMetric: string;
    readonly reason: string;
  };
}

function inferRenderingTier(building: CityBuilding, hasAdmittedChallenge: boolean): Cap1RenderingTier {
  if (hasAdmittedChallenge) return 'suspended';
  if (building.mappingSource === 'declared-only') return 'declared-only';
  if (building.verificationRecord?.executed) return 'gate-backed';
  if (building.mappingSource === 'llm-draft') return 'asserted-by-worker';
  if (building.testLinkage === 'crate-tested' || building.testLinkage === 'stem-paired') return 'reduced-fidelity';
  return 'report-fact';
}

/**
 * Builds the shared RFC6-18 `"Why this answer?"` fact set for a selected entity.
 * Contains ONLY closed RFC6-19 classes (zero lens/height/color/x/z fields).
 */
export function buildWhyThisAnswerDrawer(
  snapshot: OrrerySnapshot,
  projection: CityProjection,
  selectionId: string,
  scenarioContext: ClosedScenarioContext = 'base',
): WhyThisAnswerDrawerResponse {
  const building = projection.buildings.find((b) => b.id === selectionId || b.fileId === selectionId);
  const capId = selectionId.replace(/^district:cap:/u, '').replace(/^district:unadopted:/u, '');
  const capability = snapshot.capabilities.find(
    (c) => c.id === capId || (building !== undefined && building.capabilityIds.includes(c.id)),
  );
  const file = building ? snapshot.files.find((f) => f.id === building.fileId) : undefined;

  const challenges = file?.challenges ?? [];
  const admittedChallenge = challenges.some((c) => c.lifecycle === 'admitted');
  const effectiveLabel: 'Observed' | 'Inferred' | 'Unknown' = admittedChallenge
    ? 'Unknown'
    : building
      ? building.epistemicLabel === 'observed'
        ? 'Observed'
        : building.epistemicLabel === 'inferred'
          ? 'Inferred'
          : 'Unknown'
      : 'Unknown';

  const primaryReason: UnknownReason | null = admittedChallenge
    ? 'challenge-suspended'
    : building?.unknownReason ?? (building === undefined ? 'reference-unresolvable' : null);
  const secondaryReasons: UnknownReason[] = [...(file?.secondaryUnknownReasons ?? [])].filter(
    (r) => r !== primaryReason,
  );
  const unknownReasonSet =
    effectiveLabel === 'Unknown'
      ? {
          primary: primaryReason ?? 'missing-evidence',
          secondary: secondaryReasons,
        }
      : undefined;

  const tier: Cap1RenderingTier = building ? inferRenderingTier(building, admittedChallenge) : 'declared-only';
  const freshness = snapshot.evaluation.freshness;

  const evidenceClassification =
    effectiveLabel === 'Unknown'
      ? {
          label: 'Unknown' as const,
          reasons: unknownReasonSet!,
          tier,
          freshness,
        }
      : {
          label: effectiveLabel,
          tier,
          freshness,
        };

  const statePlane =
    scenarioContext === 'historical'
      ? ('historical' as const)
      : scenarioContext === 'proposed'
        ? ('proposed' as const)
        : effectiveLabel === 'Inferred'
          ? ('inferred' as const)
          : ('observed' as const);

  const workItem = file?.workState;
  const chainState: Cap1ChainState | undefined = workItem?.reconciliationChainState;
  const relatedWorkState =
    workItem !== undefined
      ? [
          {
            workId: workItem.workId,
            ...(workItem.normalizedWorkState !== undefined ? { normalizedState: workItem.normalizedWorkState } : {}),
          },
        ]
      : undefined;

  const factSet: Cap1ExplanationFactSet = {
    selection: selectionId,
    evaluation: {
      snapshot: snapshot.evaluation.snapshotRevision,
      asOf: snapshot.evaluation.asOfInstant,
    },
    scenarioContext,
    ...(capability !== undefined
      ? {
          owningAuthority: {
            authority: capability.declaredBy,
            governingRevision: capability.adoptionRef ?? snapshot.evaluation.snapshotRevision,
          },
        }
      : {}),
    sourceRevision: snapshot.evaluation.snapshotRevision,
    statePlane,
    evidenceClassification,
    freshness,
    ...(unknownReasonSet !== undefined ? { unknownReasons: unknownReasonSet } : {}),
    ...(challenges.length > 0
      ? {
          challengeState: challenges.map((c) => ({
            challengeId: c.challengeId,
            lifecycle: c.lifecycle,
          })),
        }
      : {}),
    ...(building?.placementKind === 'unknown-placed-contradiction'
      ? {
          contradictionState: [
            {
              subject: building.fileId,
              state: 'pending-adjudication' as const,
            },
          ],
        }
      : {}),
    ...(relatedWorkState !== undefined ? { relatedWorkState } : {}),
    ...(chainState !== undefined ? { reconciliationState: chainState } : {}),
  };

  return {
    drawerName: WHY_THIS_ANSWER_LABEL,
    factSet,
  };
}

/**
 * Surface-local `"explain this encoding"` affordance (RFC9-3 / RFC9-26 / REQ-005 S1).
 * Resolves `.syzygy/map/**` channel provenance and underlying drawer metrics without
 * adding any lens-specific fields to the shared RFC6-18 `ExplanationFactSet`.
 */
export function buildExplainThisEncoding(
  projection: CityProjection,
  buildingId: string,
  mapConfigArtifact = '.syzygy/map/channel-registry.json',
): SurfaceLocalEncodingExplanation | null {
  const b = projection.buildings.find((item) => item.id === buildingId || item.fileId === buildingId);
  if (!b) return null;
  const hEntry = requireRegisteredChannel(b.explanation.heightChannelId);
  const cEntry = requireRegisteredChannel(b.explanation.colorChannelId);
  const pEntry = requireRegisteredChannel(b.explanation.proximityChannelId);

  return {
    affordanceName: EXPLAIN_THIS_ENCODING_LABEL,
    buildingId: b.id,
    mapConfigArtifact,
    viewId: projection.viewId,
    lensId: projection.lensId,
    heightChannel: {
      id: hEntry.id,
      unit: hEntry.unit,
      window: hEntry.window ?? null,
      adoptionRef: hEntry.adoptionRef,
      underlyingDrawerMetric: hEntry.sourceMetric,
      reason: b.explanation.heightReason,
    },
    colorChannel: {
      id: cEntry.id,
      unit: cEntry.unit,
      window: cEntry.window ?? null,
      adoptionRef: cEntry.adoptionRef,
      underlyingDrawerMetric: cEntry.sourceMetric,
      reason: b.explanation.colorReason,
    },
    proximityChannel: {
      id: pEntry.id,
      unit: pEntry.unit,
      adoptionRef: pEntry.adoptionRef,
      underlyingDrawerMetric: pEntry.sourceMetric,
      reason: b.explanation.proximityReason,
    },
  };
}

export interface ProviderAvailabilityResult {
  readonly ok: boolean;
  readonly providerId: string | null;
  readonly epistemicLabel: 'inferred' | 'unknown';
  readonly unknownReason: UnknownReason | null;
  readonly detail: string;
}

/**
 * RFC9-30 / SEC-2: An Inferred view whose required provider is unconfigured or
 * undeclared degrades cleanly to Unknown (`unconsented-source-or-provider`)
 * rather than throwing or inventing fallback heuristics.
 */
export function evaluateInferredProviderAvailability(
  declaredProviders: readonly { readonly id: string; readonly label: string; readonly declaredBy: string }[] | undefined,
  requiredProviderId: string | null | undefined,
): ProviderAvailabilityResult {
  const list = declaredProviders ?? [];
  if (!requiredProviderId || !requiredProviderId.trim()) {
    if (list.length === 0) {
      return {
        ok: false,
        providerId: null,
        epistemicLabel: 'unknown',
        unknownReason: 'unconsented-source-or-provider',
        detail: 'No declared SEC-2 inference provider is configured; Inferred view degraded to Unknown (unconsented-source-or-provider).',
      };
    }
    return {
      ok: true,
      providerId: list[0]!.id,
      epistemicLabel: 'inferred',
      unknownReason: null,
      detail: `Using declared SEC-2 provider "${list[0]!.id}" (${list[0]!.declaredBy}).`,
    };
  }
  const matched = list.find((p) => p.id === requiredProviderId.trim());
  if (!matched) {
    return {
      ok: false,
      providerId: null,
      epistemicLabel: 'unknown',
      unknownReason: 'unconsented-source-or-provider',
      detail: `Required inference provider "${requiredProviderId}" is not declared/consented under SEC-2; degraded cleanly to Unknown (unconsented-source-or-provider).`,
    };
  }
  return {
    ok: true,
    providerId: matched.id,
    epistemicLabel: 'inferred',
    unknownReason: null,
    detail: `Declared SEC-2 provider "${matched.id}" available (${matched.declaredBy}).`,
  };
}
