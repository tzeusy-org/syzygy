import { sha256Hex } from './hash.js';
import type {
  CityProjection,
  EpistemicLabel,
  FreshnessState,
  OrreryEvaluation,
  OrrerySnapshot,
  ProposedHollowBuilding,
  ProposedWireframeDistrict,
  RenderedProposal,
  UnknownReason,
} from './types.js';
import type { ClosedScenarioContext } from './drawer-bridge.js';

/**
 * REQ-orrery-map-surface-008 (RFC2-4, RFC6-24, RFC9-38, RFC9-39, RFC9-40):
 * - Scene evaluation stamp `(snapshotRevision, asOfInstant)` + non-default branch marker
 *   + zero wall-clock decay (`wallClockDecayDisabled: true`).
 * - Monotonic between-evaluation transition validation (`RFC2-4`) + labelled transition framing.
 * - Four distinct approved-intent states in closed context `base`.
 * - Multi-proposal compatibility gating (`incompatible-scenario` refusal), deterministic merge,
 *   non-solid wireframe guarantee at every zoom, and side-by-side comparison anchored on shared districts.
 */

export interface SceneEvaluationHeader {
  readonly scenarioContext: ClosedScenarioContext;
  readonly snapshotRevision: string;
  readonly asOfInstant: string;
  readonly branchName: string;
  readonly defaultBranchName: string;
  readonly isNonDefaultBranch: boolean;
  readonly nonDefaultBranchMarker: string | null;
  readonly wallClockDecayDisabled: true;
  readonly evaluationStamp: string;
}

export function buildSceneEvaluationHeader(
  evaluation: OrreryEvaluation,
  options: {
    readonly scenarioContext?: ClosedScenarioContext;
    readonly branchName?: string;
    readonly defaultBranchName?: string;
  } = {},
): SceneEvaluationHeader {
  const scenarioContext: ClosedScenarioContext = options.scenarioContext ?? 'base';
  const defaultBranchName = options.defaultBranchName?.trim() || 'main';
  const branchName = options.branchName?.trim() || defaultBranchName;
  const isNonDefaultBranch = branchName !== defaultBranchName;
  return {
    scenarioContext,
    snapshotRevision: evaluation.snapshotRevision,
    asOfInstant: evaluation.asOfInstant,
    branchName,
    defaultBranchName,
    isNonDefaultBranch,
    nonDefaultBranchMarker: isNonDefaultBranch
      ? `Non-default branch: ${branchName} (default: ${defaultBranchName})`
      : null,
    wallClockDecayDisabled: true,
    evaluationStamp: `${evaluation.snapshotRevision} @ ${evaluation.asOfInstant} [${scenarioContext}]`,
  };
}

export interface ClaimFreshnessTuple {
  readonly entityId: string;
  readonly epistemicLabel: EpistemicLabel;
  readonly freshness: FreshnessState;
}

export interface MonotonicTransitionCheckResult {
  readonly ok: boolean;
  readonly transitionLabel: string;
  readonly isTruthFrame: false;
  readonly sameSnapshot: boolean;
  readonly violations: readonly string[];
}

const EPISTEMIC_RANK: Readonly<Record<EpistemicLabel, number>> = {
  unknown: 0,
  inferred: 1,
  observed: 2,
};

const FRESHNESS_RANK: Readonly<Record<FreshnessState, number>> = {
  broken: 0,
  superseded: 1,
  stale: 2,
  fresh: 3,
};

/**
 * RFC2-4: Advancing to a later `asOfInstant` over the SAME unchanged `snapshotRevision`
 * may only degrade claims monotonically (never upgrade `unknown -> observed` or
 * `stale -> fresh` without a new snapshot/evidence). Returns a labelled between-evaluation
 * transition frame (`isTruthFrame: false`).
 */
export function checkMonotonicEvaluationTransition(
  prevEval: OrreryEvaluation,
  nextEval: OrreryEvaluation,
  prevClaims: readonly ClaimFreshnessTuple[],
  nextClaims: readonly ClaimFreshnessTuple[],
): MonotonicTransitionCheckResult {
  const sameSnapshot = prevEval.snapshotRevision === nextEval.snapshotRevision;
  const prevMs = Date.parse(prevEval.asOfInstant);
  const nextMs = Date.parse(nextEval.asOfInstant);
  const violations: string[] = [];

  if (!Number.isFinite(prevMs) || !Number.isFinite(nextMs)) {
    violations.push('RFC2-4 fail-closed: invalid or unparseable evaluation asOfInstant timestamp.');
  } else if (sameSnapshot) {
    if (nextMs < prevMs) {
      violations.push(
        `RFC2-4 fail-closed: backwards asOfInstant (${prevEval.asOfInstant} -> ${nextEval.asOfInstant}) on unchanged snapshot ${nextEval.snapshotRevision}.`,
      );
    } else if (nextMs === prevMs) {
      // RFC2-3 / VIS-7: identical (snapshotRevision, asOfInstant) must produce identical evaluation & claims.
      if (nextEval.freshness !== prevEval.freshness) {
        violations.push(
          `RFC2-3 determinism violation: evaluation freshness changed (${prevEval.freshness} -> ${nextEval.freshness}) at identical (snapshot, asOfInstant).`,
        );
      }
      const prevById = new Map(prevClaims.map((c) => [c.entityId, c]));
      const nextById = new Map(nextClaims.map((c) => [c.entityId, c]));
      for (const next of nextClaims) {
        const prev = prevById.get(next.entityId);
        if (!prev || prev.epistemicLabel !== next.epistemicLabel || prev.freshness !== next.freshness) {
          violations.push(
            `RFC2-3 determinism violation on "${next.entityId}": claim changed at identical (snapshot, asOfInstant).`,
          );
        }
      }
      for (const prev of prevClaims) {
        if (!nextById.has(prev.entityId)) {
          violations.push(
            `RFC2-3 determinism violation on "${prev.entityId}": claim disappeared at identical (snapshot, asOfInstant).`,
          );
        }
      }
    } else {
      // nextMs > prevMs on unchanged snapshot: may only degrade claims monotonically, never establish or improve!
      if (FRESHNESS_RANK[nextEval.freshness] > FRESHNESS_RANK[prevEval.freshness]) {
        violations.push(
          `RFC2-4 monotonicity violation: evaluation freshness upgraded ${prevEval.freshness} -> ${nextEval.freshness} on unchanged snapshot ${nextEval.snapshotRevision}.`,
        );
      }
      const prevById = new Map(prevClaims.map((c) => [c.entityId, c]));
      for (const next of nextClaims) {
        const prev = prevById.get(next.entityId);
        if (!prev) {
          if (next.epistemicLabel !== 'unknown') {
            violations.push(
              `RFC2-4 monotonicity violation on "${next.entityId}": newly established ${next.epistemicLabel} claim on unchanged snapshot ${nextEval.snapshotRevision}.`,
            );
          }
          continue;
        }
        if (EPISTEMIC_RANK[next.epistemicLabel] > EPISTEMIC_RANK[prev.epistemicLabel]) {
          violations.push(
            `RFC2-4 monotonicity violation on "${next.entityId}": epistemic label upgraded ${prev.epistemicLabel} -> ${next.epistemicLabel} on unchanged snapshot ${nextEval.snapshotRevision}.`,
          );
        }
        if (FRESHNESS_RANK[next.freshness] > FRESHNESS_RANK[prev.freshness]) {
          violations.push(
            `RFC2-4 monotonicity violation on "${next.entityId}": freshness upgraded ${prev.freshness} -> ${next.freshness} on unchanged snapshot ${nextEval.snapshotRevision}.`,
          );
        }
      }
    }
  }

  return {
    ok: violations.length === 0,
    transitionLabel: `Between-evaluation transition: ${prevEval.snapshotRevision}@${prevEval.asOfInstant} -> ${nextEval.snapshotRevision}@${nextEval.asOfInstant} (transition — not a truth frame)`,
    isTruthFrame: false,
    sameSnapshot,
    violations,
  };
}

export type ApprovedIntentState =
  | 'present-and-intended'
  | 'present-and-unintended'
  | 'intended-and-absent'
  | 'contradicted';

export interface ApprovedIntentInput {
  readonly id: string;
  readonly label: string;
  readonly state: ApprovedIntentState;
  readonly capabilityId?: string | null;
  readonly unknownReason?: UnknownReason;
  readonly resolutionRoute?: string;
  readonly adjudicationRoute?: string;
}

export interface RenderedApprovedIntentItem {
  readonly id: string;
  readonly label: string;
  readonly scenarioContext: 'base';
  readonly state: ApprovedIntentState;
  readonly capabilityId: string | null;
  readonly epistemicLabel: EpistemicLabel;
  readonly unknownReason: UnknownReason | null;
  readonly unknownLabel: 'Unknown' | null;
  readonly renderingTreatment:
    | 'solid-declared-intended'
    | 'solid-unintended-badge'
    | 'marked-expandable-vacancy'
    | 'contradicted-unknown-conflict';
  readonly rendersEmptyGround: false;
  readonly expandable: boolean;
  readonly resolutionRoute: string | null;
  readonly adjudicationRoute: string | null;
}

export function projectApprovedIntentStates(
  items: readonly ApprovedIntentInput[],
): readonly RenderedApprovedIntentItem[] {
  return items.map((item) => {
    if (item.state === 'present-and-intended') {
      return {
        id: item.id,
        label: item.label,
        scenarioContext: 'base',
        state: item.state,
        capabilityId: item.capabilityId ?? null,
        epistemicLabel: 'observed',
        unknownReason: null,
        unknownLabel: null,
        renderingTreatment: 'solid-declared-intended',
        rendersEmptyGround: false,
        expandable: true,
        resolutionRoute: null,
        adjudicationRoute: null,
      };
    }
    if (item.state === 'present-and-unintended') {
      return {
        id: item.id,
        label: item.label,
        scenarioContext: 'base',
        state: item.state,
        capabilityId: item.capabilityId ?? null,
        epistemicLabel: 'observed',
        unknownReason: null,
        unknownLabel: null,
        renderingTreatment: 'solid-unintended-badge',
        rendersEmptyGround: false,
        expandable: true,
        resolutionRoute: item.resolutionRoute ?? `reconcile:unintended:${item.id}`,
        adjudicationRoute: null,
      };
    }
    if (item.state === 'intended-and-absent') {
      return {
        id: item.id,
        label: `${item.label} (Vacant — Intended & Absent — Unknown)`,
        scenarioContext: 'base',
        state: item.state,
        capabilityId: item.capabilityId ?? null,
        epistemicLabel: 'unknown',
        unknownReason: item.unknownReason ?? 'mapping-coverage-absent',
        unknownLabel: 'Unknown',
        renderingTreatment: 'marked-expandable-vacancy',
        rendersEmptyGround: false,
        expandable: true,
        resolutionRoute: item.resolutionRoute ?? `implement:capability:${item.capabilityId ?? item.id}`,
        adjudicationRoute: null,
      };
    }
    return {
      id: item.id,
      label: `${item.label} (Contradicted Intent — Unknown)`,
      scenarioContext: 'base',
      state: 'contradicted',
      capabilityId: item.capabilityId ?? null,
      epistemicLabel: 'unknown',
      unknownReason: 'contradicted-pending-adjudication',
      unknownLabel: 'Unknown',
      renderingTreatment: 'contradicted-unknown-conflict',
      rendersEmptyGround: false,
      expandable: true,
      resolutionRoute: item.adjudicationRoute ?? `adjudicate:intent:${item.id}`,
      adjudicationRoute: item.adjudicationRoute ?? `adjudicate:intent:${item.id}`,
    };
  });
}

export interface ProposalCandidateEntry {
  readonly proposal: RenderedProposal;
  /** Explicit symmetric IDs of proposals declared compatible for merging (RFC9-40). */
  readonly compatibleWith?: readonly string[];
}

export type ProposalScenarioComposition =
  | {
      readonly ok: false;
      readonly errorCode: 'incompatible-scenario';
      readonly scenarioContext: 'proposed';
      readonly reason: string;
      readonly candidateFutures: readonly {
        readonly proposalId: string;
        readonly title: string;
        readonly exclusivityGroup: string | null;
        readonly selectableOneAtATime: true;
      }[];
      readonly mergedProposal: null;
    }
  | {
      readonly ok: true;
      readonly scenarioContext: 'proposed';
      readonly baseEvaluationStamp: string;
      readonly nonSolidAtAllZooms: true;
      readonly allowedGreen: false;
      readonly proposalIds: readonly string[];
      readonly mergedWireframeDistricts: readonly ProposedWireframeDistrict[];
      readonly mergedHollowBuildings: readonly ProposedHollowBuilding[];
      readonly mergeDigest: string;
    };

/**
 * RFC9-40 / REQ-008 S2: Refuses any pair in the same exclusivityGroup OR lacking
 * explicit mutual `compatibleWith` declaration (`incompatible-scenario`), returning
 * N candidate futures selectable one at a time without unioning them.
 * For explicitly compatible proposals, computes a deterministic non-solid merge.
 */
export function composeProposalScenario(
  snapshot: OrrerySnapshot,
  candidates: readonly ProposalCandidateEntry[],
): ProposalScenarioComposition {
  const baseStamp = `${snapshot.evaluation.snapshotRevision} @ ${snapshot.evaluation.asOfInstant}`;
  if (candidates.length === 0) {
    return {
      ok: true,
      scenarioContext: 'proposed',
      baseEvaluationStamp: baseStamp,
      nonSolidAtAllZooms: true,
      allowedGreen: false,
      proposalIds: [],
      mergedWireframeDistricts: [],
      mergedHollowBuildings: [],
      mergeDigest: sha256Hex(JSON.stringify({ baseStamp, proposalIds: [] })),
    };
  }

  const dedupedFutures = () => {
    const seen = new Set<string>();
    const out: {
      readonly proposalId: string;
      readonly title: string;
      readonly exclusivityGroup: string | null;
      readonly selectableOneAtATime: true;
    }[] = [];
    for (const c of candidates) {
      if (seen.has(c.proposal.id)) continue;
      seen.add(c.proposal.id);
      out.push({
        proposalId: c.proposal.id,
        title: c.proposal.title,
        exclusivityGroup: c.proposal.exclusivityGroup,
        selectableOneAtATime: true as const,
      });
    }
    return out;
  };

  // Reject duplicate proposal IDs and base-snapshot skew fail-closed (RFC9-40).
  const seenProposalIds = new Set<string>();
  for (const c of candidates) {
    if (c.proposal.provenance.snapshotRevision !== snapshot.evaluation.snapshotRevision) {
      return {
        ok: false,
        errorCode: 'incompatible-scenario',
        scenarioContext: 'proposed',
        reason: `RFC9-40 fail-closed: proposal "${c.proposal.id}" targets snapshot "${c.proposal.provenance.snapshotRevision}", not active snapshot "${snapshot.evaluation.snapshotRevision}".`,
        candidateFutures: dedupedFutures(),
        mergedProposal: null,
      };
    }
    if (seenProposalIds.has(c.proposal.id)) {
      return {
        ok: false,
        errorCode: 'incompatible-scenario',
        scenarioContext: 'proposed',
        reason: `RFC9-40 fail-closed: duplicate proposal ID "${c.proposal.id}" cannot be merged with itself.`,
        candidateFutures: dedupedFutures(),
        mergedProposal: null,
      };
    }
    seenProposalIds.add(c.proposal.id);
  }

  if (candidates.length > 1) {
    for (let i = 0; i < candidates.length; i += 1) {
      for (let j = i + 1; j < candidates.length; j += 1) {
        const a = candidates[i]!;
        const b = candidates[j]!;
        const sameGroup =
          a.proposal.exclusivityGroup !== null &&
          b.proposal.exclusivityGroup !== null &&
          a.proposal.exclusivityGroup === b.proposal.exclusivityGroup;
        const mutuallyCompatible =
          (a.compatibleWith ?? []).includes(b.proposal.id) &&
          (b.compatibleWith ?? []).includes(a.proposal.id);

        if (sameGroup || !mutuallyCompatible) {
          return {
            ok: false,
            errorCode: 'incompatible-scenario',
            scenarioContext: 'proposed',
            reason: sameGroup
              ? `RFC9-40 fail-closed: proposals "${a.proposal.id}" and "${b.proposal.id}" share exclusivityGroup "${a.proposal.exclusivityGroup}"; refusing union — select one of ${candidates.length} candidate futures.`
              : `RFC9-40 fail-closed: proposals "${a.proposal.id}" and "${b.proposal.id}" lack declared mutual compatibility; refusing union — select one of ${candidates.length} candidate futures.`,
            candidateFutures: dedupedFutures(),
            mergedProposal: null,
          };
        }
      }
    }
  }

  const sorted = [...candidates].sort((a, b) =>
    a.proposal.id < b.proposal.id ? -1 : a.proposal.id > b.proposal.id ? 1 : 0,
  );
  const mergedWireframeDistricts = sorted.flatMap((c) => c.proposal.wireframeDistricts);
  const mergedHollowBuildings = sorted.flatMap((c) => c.proposal.hollowBuildings);
  const proposalIds = sorted.map((c) => c.proposal.id);
  const mergeDigest = sha256Hex(
    JSON.stringify({ baseStamp, proposalIds, mergedWireframeDistricts, mergedHollowBuildings }),
  );

  return {
    ok: true,
    scenarioContext: 'proposed',
    baseEvaluationStamp: baseStamp,
    nonSolidAtAllZooms: true,
    allowedGreen: false,
    proposalIds,
    mergedWireframeDistricts,
    mergedHollowBuildings,
    mergeDigest,
  };
}

export interface SideBySideProposalComparison {
  readonly scenarioContext: 'proposed';
  readonly baseEvaluationStamp: string;
  readonly leftProposalId: string;
  readonly rightProposalId: string;
  readonly sharedAnchorDistrictIds: readonly string[];
  readonly leftOnlyItemIds: readonly string[];
  readonly rightOnlyItemIds: readonly string[];
  readonly overlappingTargetPaths: readonly string[];
  readonly nonSolidAtAllZooms: true;
}

export function compareProposalsSideBySide(
  projection: CityProjection,
  left: RenderedProposal,
  right: RenderedProposal,
): SideBySideProposalComparison {
  const sharedAnchorDistrictIds = projection.districts
    .filter((d) => d.kind === 'capability' && d.annexOf === null)
    .map((d) => d.id)
    .sort();
  const leftPaths = new Set(left.hollowBuildings.filter((h) => h.status === 'placed').map((h) => h.path));
  const rightPaths = new Set(right.hollowBuildings.filter((h) => h.status === 'placed').map((h) => h.path));
  const overlappingTargetPaths = [...leftPaths].filter((p) => rightPaths.has(p)).sort();

  const leftOnlyItemIds = left.hollowBuildings
    .filter((h) => h.status === 'placed' && !rightPaths.has(h.path))
    .map((h) => h.id)
    .sort();
  const rightOnlyItemIds = right.hollowBuildings
    .filter((h) => h.status === 'placed' && !leftPaths.has(h.path))
    .map((h) => h.id)
    .sort();

  return {
    scenarioContext: 'proposed',
    baseEvaluationStamp: `${projection.evaluation.snapshotRevision} @ ${projection.evaluation.asOfInstant}`,
    leftProposalId: left.id,
    rightProposalId: right.id,
    sharedAnchorDistrictIds,
    leftOnlyItemIds,
    rightOnlyItemIds,
    overlappingTargetPaths,
    nonSolidAtAllZooms: true,
  };
}
