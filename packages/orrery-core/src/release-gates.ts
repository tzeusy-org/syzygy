import type { ClosedScenarioContext } from './drawer-bridge.js';
import type {
  Cap1ChainState,
  Cap1RenderingTier,
  EpistemicLabel,
  FreshnessState,
  NormalizedWorkState,
  SiblingSurfaceState,
  UnknownReason,
} from './types.js';

/**
 * Complete `RFC9-46` cross-surface equivalence verifier, `RFC9-48` WCAG AA contrast
 * calculator, and `RFC9-47`/`RFC9-47(a)` release-gate & `RFC9-1..RFC9-57` registry-
 * completeness runner (`REQ-orrery-map-surface-014`).
 *
 * 100% browser-pure.
 */

export interface SurfaceEntitySnapshot {
  readonly entityId: string;
  readonly epistemicLabel: EpistemicLabel;
  readonly renderingTier: Cap1RenderingTier | null;
  readonly unknownReason: UnknownReason | null;
  readonly freshness: FreshnessState;
  readonly siblingStates: readonly SiblingSurfaceState[];
  readonly challengePending: boolean;
  readonly evidenceLinks: readonly string[];
  readonly normalizedWorkState: NormalizedWorkState | null;
  readonly reconciliationChainState: Cap1ChainState | null;
}

export interface SurfaceEdgeSnapshot {
  readonly id: string;
  readonly kind: string;
  readonly fromId: string;
  readonly toId: string;
  readonly positionalState?: 'honored' | 'not-honored' | 'unknown';
}

export interface SurfaceBacklogPartition {
  readonly recorded: boolean;
  readonly refreshClearableCount: number | null;
  readonly structurallyUnhonorableCount: number | null;
}

export interface SurfaceEquivalenceTuple {
  readonly surfaceName: '3d' | 'tabular' | 'keyboard' | 'machine';
  readonly evaluationId: string;
  readonly diffPair?: { readonly baseRevision: string; readonly targetRevision: string } | null;
  readonly scenarioContext: ClosedScenarioContext;
  readonly lensId: string;
  readonly declaredScopeDisclosure: string | null;
  readonly entities: readonly SurfaceEntitySnapshot[];
  readonly edges: readonly SurfaceEdgeSnapshot[];
  readonly counts: {
    readonly total: number;
    readonly observed: number;
    readonly inferred: number;
    readonly unknown: number;
  };
  readonly backlogPartition: SurfaceBacklogPartition;
  readonly activeStoryDigest?: string | null;
  readonly classifierCoverageDigest?: string | null;
  readonly speculativeEstimateDigest?: string | null;
  readonly historicalDiffDigest?: string | null;
  /** RFC6-23: non-3D surface may expose finer member detail over an aggregated 3D district when explicitly disclosed without contradicting 3D. */
  readonly disclosedFinerDetail?: {
    readonly aggregated3dEntityIds: readonly string[];
    readonly expandedMemberEntityIds: readonly string[];
    readonly disclosure: string;
  } | null;
}

export interface CrossSurfaceEquivalenceReport {
  readonly ok: boolean;
  readonly checkedSurfaces: readonly string[];
  readonly disagreements: readonly string[];
  readonly disclosedFinerDetailVerified: boolean;
}

/** RFC6-24 closed three-value scenario context set: base | proposed | historical (NEVER a 4th context!). */
const VALID_SCENARIO_CONTEXTS = new Set<string>(['base', 'proposed', 'historical']);

function stableJson(val: unknown): string {
  return JSON.stringify(val);
}

function canonicalEntity(e: SurfaceEntitySnapshot): SurfaceEntitySnapshot {
  return {
    ...e,
    siblingStates: [...e.siblingStates].sort(),
    evidenceLinks: [...e.evidenceLinks].sort(),
  };
}

/**
 * Verifies exact 1:1 semantic equivalence across 3D, tabular, keyboard, and machine
 * projections over the complete `RFC9-46` tuple (REQ-orrery-map-surface-014 S1).
 * Fails closed on:
 * - Any illegal scenario context outside closed RFC6-24 set (`base | proposed | historical`)
 * - Fabricated `0` counts on an unrecorded `RFC9-15(b)` backlog partition
 * - Duplicate entity IDs or internal `counts` vs `entities` discrepancies
 * - Per-surface `RFC6-23` disclosed finer detail lacking explicit disclosure, missing 3D target,
 *   or contradicting the 3D aggregate's epistemic label or freshness!
 */
export function verifyCrossSurfaceEquivalence(
  surfaces: readonly SurfaceEquivalenceTuple[],
): CrossSurfaceEquivalenceReport {
  const disagreements: string[] = [];
  if (surfaces.length < 2) {
    return {
      ok: false,
      checkedSurfaces: surfaces.map((s) => s.surfaceName),
      disagreements: ['RFC9-46 fail-closed: equivalence check requires at least 2 surfaces (e.g. 3d + tabular + machine).'],
      disclosedFinerDetailVerified: false,
    };
  }

  const ref = surfaces.find((s) => s.surfaceName === '3d') ?? surfaces[0]!;
  let anyFinerVerified = false;

  const indexEntities = (s: SurfaceEquivalenceTuple): Map<string, SurfaceEntitySnapshot> => {
    const map = new Map<string, SurfaceEntitySnapshot>();
    let obs = 0;
    let inf = 0;
    let unk = 0;
    for (const ent of s.entities) {
      if (map.has(ent.entityId)) {
        disagreements.push(`${s.surfaceName}: duplicate entityId "${ent.entityId}".`);
      }
      map.set(ent.entityId, canonicalEntity(ent));
      if (ent.epistemicLabel === 'observed') obs += 1;
      else if (ent.epistemicLabel === 'inferred') inf += 1;
      else unk += 1;
    }
    const usesFinerExpansion = Boolean(
      s.disclosedFinerDetail &&
        s.disclosedFinerDetail.disclosure.trim().length > 0 &&
        s.disclosedFinerDetail.expandedMemberEntityIds.length > 0,
    );
    if (
      !usesFinerExpansion &&
      (s.counts.total !== s.entities.length ||
        s.counts.observed !== obs ||
        s.counts.inferred !== inf ||
        s.counts.unknown !== unk)
    ) {
      disagreements.push(
        `${s.surfaceName}: internal counts mismatch against entities (declared ${stableJson(s.counts)} vs actual {total:${s.entities.length},observed:${obs},inferred:${inf},unknown:${unk}}).`,
      );
    }
    return map;
  };

  for (const s of surfaces) {
    if (!VALID_SCENARIO_CONTEXTS.has(s.scenarioContext)) {
      disagreements.push(
        `${s.surfaceName}: illegal scenarioContext "${String(s.scenarioContext)}" (RFC6-24 closed set: base|proposed|historical).`,
      );
    }
    // RFC9-15(b): unrecorded backlog partitions must NEVER be fabricated as 0!
    if (
      !s.backlogPartition.recorded &&
      (s.backlogPartition.refreshClearableCount !== null || s.backlogPartition.structurallyUnhonorableCount !== null)
    ) {
      disagreements.push(`${s.surfaceName}: unrecorded RFC9-15(b) backlog partition fabricated numeric counts instead of null.`);
    }
  }

  const sortEdges = (edges: readonly SurfaceEdgeSnapshot[]) =>
    [...edges].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const refEdgesJson = stableJson(sortEdges(ref.edges));
  const refEntityById = indexEntities(ref);

  for (const cand of surfaces) {
    if (cand === ref) continue;
    const tag = `${ref.surfaceName} vs ${cand.surfaceName}`;
    if (cand.evaluationId !== ref.evaluationId) {
      disagreements.push(`${tag}: evaluationId mismatch (${ref.evaluationId} != ${cand.evaluationId}).`);
    }
    if (stableJson(cand.diffPair ?? null) !== stableJson(ref.diffPair ?? null)) {
      disagreements.push(`${tag}: diffPair mismatch.`);
    }
    if (cand.scenarioContext !== ref.scenarioContext) {
      disagreements.push(`${tag}: scenarioContext mismatch (${ref.scenarioContext} != ${cand.scenarioContext}).`);
    }
    if (cand.lensId !== ref.lensId) {
      disagreements.push(`${tag}: lensId mismatch (${ref.lensId} != ${cand.lensId}).`);
    }
    if ((cand.declaredScopeDisclosure ?? null) !== (ref.declaredScopeDisclosure ?? null)) {
      disagreements.push(`${tag}: RFC6-16 declaredScopeDisclosure mismatch.`);
    }
    if (stableJson(cand.counts) !== stableJson(ref.counts)) {
      disagreements.push(`${tag}: counts mismatch (${stableJson(ref.counts)} != ${stableJson(cand.counts)}).`);
    }
    if (stableJson(cand.backlogPartition) !== stableJson(ref.backlogPartition)) {
      disagreements.push(`${tag}: RFC9-15(b) backlogPartition mismatch.`);
    }
    if (stableJson(sortEdges(cand.edges)) !== refEdgesJson) {
      disagreements.push(`${tag}: edges / RFC9-9(b) positional state mismatch.`);
    }
    for (const key of [
      'activeStoryDigest',
      'classifierCoverageDigest',
      'speculativeEstimateDigest',
      'historicalDiffDigest',
    ] as const) {
      if ((cand[key] ?? null) !== (ref[key] ?? null)) {
        disagreements.push(`${tag}: ${key} mismatch.`);
      }
    }

    const candEntityById = indexEntities(cand);
    // Scoped STRICTLY per candidate surface — never hoisted across loop iterations!
    const finer = cand.disclosedFinerDetail;
    const expandedMemberSet = new Set(finer?.expandedMemberEntityIds ?? []);
    const aggregated3dSet = new Set(finer?.aggregated3dEntityIds ?? []);
    const candFinerValid = Boolean(
      finer &&
        finer.disclosure.trim().length > 0 &&
        expandedMemberSet.size > 0 &&
        aggregated3dSet.size > 0 &&
        [...aggregated3dSet].every((aggId) => refEntityById.has(aggId)),
    );

    if (finer && !candFinerValid) {
      disagreements.push(`${tag}: invalid or empty RFC6-23 disclosedFinerDetail on ${cand.surfaceName}.`);
    }
    if (candFinerValid) {
      // RFC6-23 non-contradiction check: expanded member entities cannot contradict aggregated 3D entities' freshness or epistemic floor!
      const aggEntities = [...aggregated3dSet].map((id) => refEntityById.get(id)!);
      const memberEntities = [...expandedMemberSet]
        .map((id) => candEntityById.get(id))
        .filter((e): e is SurfaceEntitySnapshot => e !== undefined);
      if (memberEntities.length !== expandedMemberSet.size) {
        disagreements.push(`${tag}: RFC6-23 disclosedFinerDetail names expandedMemberEntityIds absent from ${cand.surfaceName}.`);
      } else {
        const aggFreshnesses = new Set(aggEntities.map((a) => a.freshness));
        const aggLabels = new Set(aggEntities.map((a) => a.epistemicLabel));
        for (const m of memberEntities) {
          if (!aggFreshnesses.has(m.freshness)) {
            disagreements.push(`${tag}: RFC6-23 contradiction — expanded member "${m.entityId}" freshness "${m.freshness}" contradicts 3D aggregate.`);
          }
          if (aggLabels.size === 1 && aggLabels.has('observed') && m.epistemicLabel === 'unknown') {
            disagreements.push(`${tag}: RFC6-23 contradiction — expanded Unknown member "${m.entityId}" hidden inside Observed-only 3D aggregate.`);
          }
        }
        anyFinerVerified = true;
      }
    }

    for (const [eid, refEnt] of refEntityById.entries()) {
      const candEnt = candEntityById.get(eid);
      if (!candEnt) {
        if (aggregated3dSet.has(eid) && candFinerValid) continue;
        disagreements.push(`${tag}: entity "${eid}" missing on ${cand.surfaceName}.`);
        continue;
      }
      if (stableJson(candEnt) !== stableJson(refEnt)) {
        disagreements.push(`${tag}: epistemic/work/challenge tuple mismatch on entity "${eid}".`);
      }
    }
    for (const eid of candEntityById.keys()) {
      if (!refEntityById.has(eid)) {
        if (expandedMemberSet.has(eid) && candFinerValid) continue;
        disagreements.push(`${tag}: unexpected entity "${eid}" on ${cand.surfaceName} without valid RFC6-23 disclosed finer detail.`);
      }
    }
  }

  return {
    ok: disagreements.length === 0,
    checkedSurfaces: surfaces.map((s) => s.surfaceName),
    disagreements,
    disclosedFinerDetailVerified: anyFinerVerified,
  };
}

/**
 * Pure WCAG 2.1 relative luminance & contrast ratio calculator (`RFC9-48`).
 * AA threshold: >= 4.5 for normal text, >= 3.0 for large text & UI focus/controls.
 */
export function computeWcagContrastRatio(hexForeground: string, hexBackground: string): number {
  const parseHex = (hex: string): [number, number, number] => {
    const clean = hex.trim().replace(/^#/u, '');
    if (!/^[0-9a-f]{6}$/iu.test(clean)) {
      throw new Error(`Invalid 6-digit hex color "${hex}"`);
    }
    return [
      Number.parseInt(clean.slice(0, 2), 16) / 255,
      Number.parseInt(clean.slice(2, 4), 16) / 255,
      Number.parseInt(clean.slice(4, 6), 16) / 255,
    ];
  };
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = (hex: string) => {
    const [r, g, b] = parseHex(hex);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const l1 = lum(hexForeground);
  const l2 = lum(hexBackground);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

/**
 * Canonical 66 clauses & sub-clauses of `RFC-0009` (`RFC9-1..RFC9-57`, including
 * `8(a)`, `9(a)`, `9(b)`, `11(a)`, `13(a)`, `14(a)`, `15(b)`, `16(d)`, `47(a)`).
 * Checked for 100% registry completeness by `checkRfc9RegistryCompleteness` (`RFC9-47(a)`).
 */
export const CANONICAL_RFC9_CLAUSES = [
  'RFC9-1', 'RFC9-2', 'RFC9-3', 'RFC9-4', 'RFC9-5', 'RFC9-6', 'RFC9-7',
  'RFC9-8', 'RFC9-8(a)', 'RFC9-9', 'RFC9-9(a)', 'RFC9-9(b)', 'RFC9-10',
  'RFC9-11', 'RFC9-11(a)', 'RFC9-12', 'RFC9-13', 'RFC9-13(a)', 'RFC9-14',
  'RFC9-14(a)', 'RFC9-15', 'RFC9-15(b)', 'RFC9-16', 'RFC9-16(d)', 'RFC9-17',
  'RFC9-18', 'RFC9-19', 'RFC9-20', 'RFC9-21', 'RFC9-22', 'RFC9-23',
  'RFC9-24', 'RFC9-25', 'RFC9-26', 'RFC9-27', 'RFC9-28', 'RFC9-29', 'RFC9-30',
  'RFC9-31', 'RFC9-32', 'RFC9-33', 'RFC9-34', 'RFC9-35', 'RFC9-36', 'RFC9-37',
  'RFC9-38', 'RFC9-39', 'RFC9-40', 'RFC9-41', 'RFC9-42', 'RFC9-43', 'RFC9-44',
  'RFC9-45', 'RFC9-46', 'RFC9-47', 'RFC9-47(a)', 'RFC9-48', 'RFC9-49', 'RFC9-50',
  'RFC9-51', 'RFC9-52', 'RFC9-53', 'RFC9-54', 'RFC9-55', 'RFC9-56', 'RFC9-57',
] as const;

export type Rfc9ClauseId = (typeof CANONICAL_RFC9_CLAUSES)[number];

/** Only these two adopted meta-boundary clauses may carry disposition 'reviewed-na' (CONTRACT-COVERAGE.md / A-522). */
const ALLOWED_REVIEWED_NA_CLAUSES = new Set<string>(['RFC9-2', 'RFC9-52']);

/** Complete 16 craft-and-care policies warranted by openspec/changes/orrery-map-surface/GOVERNING-DEPENDENCIES.md. */
export const REQUIRED_CRAFT_AND_CARE_POLICIES = [
  'CC-BAR-4',
  'CC-BAR-5',
  'CC-PERF-1',
  'CC-PERF-2',
  'CC-PERF-3',
  'CC-SEC-1',
  'CC-SEC-2',
  'CC-SEC-3',
  'CC-SEC-4',
  'CC-SEC-5',
  'CC-TEST-3',
  'CC-VIZ-1',
  'CC-VIZ-2',
  'CC-VIZ-3',
  'CC-VIZ-4',
  'CC-VIZ-5',
] as const;

export type Rfc9ReleaseGateId =
  | 'gate-equivalence'
  | 'gate-accessibility'
  | 'gate-layout-determinism-stability'
  | 'gate-proximity-backlog'
  | 'gate-palette-legends-unknowns-aggregates'
  | 'gate-anti-conflation'
  | 'gate-labels-sec5'
  | 'gate-motion-walkthrough'
  | 'gate-multi-topology-views'
  | 'gate-source-stories'
  | 'gate-deterministic-classifiers'
  | 'gate-speculative-estimates'
  | 'gate-historical-diff'
  | 'gate-registry-completeness';

export interface Rfc9ClauseMapping {
  readonly clause: Rfc9ClauseId;
  readonly disposition: 'enforced' | 'post-v1' | 'reviewed-na';
  readonly requirements: readonly string[];
  readonly gateId: Rfc9ReleaseGateId | null;
}

/** Complete 66-clause RFC-0009 registry synced 1:1 with CONTRACT-COVERAGE.md & spec.md warrants.contracts[]. */
export const DEFAULT_RFC9_CLAUSE_REGISTRY: readonly Rfc9ClauseMapping[] = [
  { clause: 'RFC9-1', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-001', 'REQ-orrery-map-surface-013'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-2', disposition: 'reviewed-na', requirements: [], gateId: null },
  { clause: 'RFC9-3', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-005'], gateId: 'gate-palette-legends-unknowns-aggregates' },
  { clause: 'RFC9-4', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-001', 'REQ-orrery-map-surface-010'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-5', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-001', 'REQ-orrery-map-surface-011', 'REQ-orrery-map-surface-012'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-6', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-001'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-7', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-001', 'REQ-orrery-map-surface-009'], gateId: 'gate-palette-legends-unknowns-aggregates' },
  { clause: 'RFC9-8', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-001'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-8(a)', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-001'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-9', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-001', 'REQ-orrery-map-surface-002', 'REQ-orrery-map-surface-010'], gateId: 'gate-proximity-backlog' },
  { clause: 'RFC9-9(a)', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-002'], gateId: 'gate-proximity-backlog' },
  { clause: 'RFC9-9(b)', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-002', 'REQ-orrery-map-surface-014'], gateId: 'gate-proximity-backlog' },
  { clause: 'RFC9-10', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-003', 'REQ-orrery-map-surface-004', 'REQ-orrery-map-surface-013'], gateId: 'gate-multi-topology-views' },
  { clause: 'RFC9-11', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-004'], gateId: 'gate-multi-topology-views' },
  { clause: 'RFC9-11(a)', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-004', 'REQ-orrery-map-surface-006', 'REQ-orrery-map-surface-010'], gateId: 'gate-multi-topology-views' },
  { clause: 'RFC9-12', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-004'], gateId: 'gate-multi-topology-views' },
  { clause: 'RFC9-13', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-002'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-13(a)', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-002'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-14', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-002', 'REQ-orrery-map-surface-009', 'REQ-orrery-map-surface-013'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-14(a)', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-002', 'REQ-orrery-map-surface-011', 'REQ-orrery-map-surface-013'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-15', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-002'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-15(b)', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-002', 'REQ-orrery-map-surface-014'], gateId: 'gate-proximity-backlog' },
  { clause: 'RFC9-16', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-002'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-16(d)', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-002', 'REQ-orrery-map-surface-013'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-17', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-002'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-18', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-002'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-19', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-003', 'REQ-orrery-map-surface-010'], gateId: 'gate-multi-topology-views' },
  { clause: 'RFC9-20', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-003'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-21', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-003'], gateId: 'gate-palette-legends-unknowns-aggregates' },
  { clause: 'RFC9-22', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-003'], gateId: 'gate-layout-determinism-stability' },
  { clause: 'RFC9-23', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-003', 'REQ-orrery-map-surface-006'], gateId: 'gate-labels-sec5' },
  { clause: 'RFC9-24', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-005', 'REQ-orrery-map-surface-008', 'REQ-orrery-map-surface-012', 'REQ-orrery-map-surface-013'], gateId: 'gate-anti-conflation' },
  { clause: 'RFC9-25', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-005'], gateId: 'gate-palette-legends-unknowns-aggregates' },
  { clause: 'RFC9-26', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-001', 'REQ-orrery-map-surface-004', 'REQ-orrery-map-surface-005', 'REQ-orrery-map-surface-007', 'REQ-orrery-map-surface-015'], gateId: 'gate-palette-legends-unknowns-aggregates' },
  { clause: 'RFC9-27', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-004', 'REQ-orrery-map-surface-005', 'REQ-orrery-map-surface-008', 'REQ-orrery-map-surface-009'], gateId: 'gate-palette-legends-unknowns-aggregates' },
  { clause: 'RFC9-28', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-004', 'REQ-orrery-map-surface-005'], gateId: 'gate-palette-legends-unknowns-aggregates' },
  { clause: 'RFC9-29', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-004', 'REQ-orrery-map-surface-006', 'REQ-orrery-map-surface-010', 'REQ-orrery-map-surface-011', 'REQ-orrery-map-surface-012', 'REQ-orrery-map-surface-013'], gateId: 'gate-labels-sec5' },
  { clause: 'RFC9-30', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-005', 'REQ-orrery-map-surface-010', 'REQ-orrery-map-surface-012'], gateId: 'gate-anti-conflation' },
  { clause: 'RFC9-31', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-007', 'REQ-orrery-map-surface-012'], gateId: 'gate-anti-conflation' },
  { clause: 'RFC9-32', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-007', 'REQ-orrery-map-surface-012', 'REQ-orrery-map-surface-014'], gateId: 'gate-anti-conflation' },
  { clause: 'RFC9-33', disposition: 'post-v1', requirements: ['REQ-orrery-map-surface-015'], gateId: 'gate-multi-topology-views' },
  { clause: 'RFC9-34', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-007'], gateId: 'gate-palette-legends-unknowns-aggregates' },
  { clause: 'RFC9-35', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-007', 'REQ-orrery-map-surface-015'], gateId: 'gate-palette-legends-unknowns-aggregates' },
  { clause: 'RFC9-36', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-004', 'REQ-orrery-map-surface-015'], gateId: 'gate-multi-topology-views' },
  { clause: 'RFC9-37', disposition: 'post-v1', requirements: ['REQ-orrery-map-surface-015'], gateId: 'gate-motion-walkthrough' },
  { clause: 'RFC9-38', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-008', 'REQ-orrery-map-surface-013'], gateId: 'gate-historical-diff' },
  { clause: 'RFC9-39', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-008'], gateId: 'gate-anti-conflation' },
  { clause: 'RFC9-40', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-008', 'REQ-orrery-map-surface-012'], gateId: 'gate-speculative-estimates' },
  { clause: 'RFC9-41', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-013'], gateId: 'gate-historical-diff' },
  { clause: 'RFC9-42', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-009'], gateId: 'gate-palette-legends-unknowns-aggregates' },
  { clause: 'RFC9-43', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-009'], gateId: 'gate-palette-legends-unknowns-aggregates' },
  { clause: 'RFC9-44', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-004', 'REQ-orrery-map-surface-009', 'REQ-orrery-map-surface-010', 'REQ-orrery-map-surface-011'], gateId: 'gate-palette-legends-unknowns-aggregates' },
  { clause: 'RFC9-45', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-009', 'REQ-orrery-map-surface-011'], gateId: 'gate-motion-walkthrough' },
  { clause: 'RFC9-46', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-007', 'REQ-orrery-map-surface-010', 'REQ-orrery-map-surface-011', 'REQ-orrery-map-surface-012', 'REQ-orrery-map-surface-013', 'REQ-orrery-map-surface-014', 'REQ-orrery-map-surface-015'], gateId: 'gate-equivalence' },
  { clause: 'RFC9-47', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-014'], gateId: 'gate-registry-completeness' },
  { clause: 'RFC9-47(a)', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-014'], gateId: 'gate-registry-completeness' },
  { clause: 'RFC9-48', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-010', 'REQ-orrery-map-surface-011', 'REQ-orrery-map-surface-012', 'REQ-orrery-map-surface-013', 'REQ-orrery-map-surface-014'], gateId: 'gate-accessibility' },
  { clause: 'RFC9-49', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-013', 'REQ-orrery-map-surface-014'], gateId: 'gate-equivalence' },
  { clause: 'RFC9-50', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-010', 'REQ-orrery-map-surface-013', 'REQ-orrery-map-surface-014'], gateId: 'gate-motion-walkthrough' },
  { clause: 'RFC9-51', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-010', 'REQ-orrery-map-surface-014'], gateId: 'gate-motion-walkthrough' },
  { clause: 'RFC9-52', disposition: 'reviewed-na', requirements: [], gateId: null },
  { clause: 'RFC9-53', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-006', 'REQ-orrery-map-surface-010'], gateId: 'gate-source-stories' },
  { clause: 'RFC9-54', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-006', 'REQ-orrery-map-surface-010', 'REQ-orrery-map-surface-015'], gateId: 'gate-source-stories' },
  { clause: 'RFC9-55', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-006', 'REQ-orrery-map-surface-011'], gateId: 'gate-deterministic-classifiers' },
  { clause: 'RFC9-56', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-006', 'REQ-orrery-map-surface-007', 'REQ-orrery-map-surface-012'], gateId: 'gate-speculative-estimates' },
  { clause: 'RFC9-57', disposition: 'enforced', requirements: ['REQ-orrery-map-surface-006', 'REQ-orrery-map-surface-013'], gateId: 'gate-historical-diff' },
];

export interface RegistryCompletenessReport {
  readonly ok: boolean;
  readonly totalCanonicalClauses: number;
  readonly mappedCount: number;
  readonly unmappedClauses: readonly string[];
  readonly invalidEntries: readonly string[];
  readonly missingPolicies: readonly string[];
}

/**
 * RFC9-47(a) registry-completeness check over all 66 clauses of `RFC9-1..RFC9-57`
 * plus all 16 craft-and-care policies. Fails closed on ANY unmapped obligation,
 * unknown clause ID, or unlawful `reviewed-na` outside adopted `{RFC9-2, RFC9-52}`.
 */
export function checkRfc9RegistryCompleteness(
  registry: readonly Rfc9ClauseMapping[] = DEFAULT_RFC9_CLAUSE_REGISTRY,
  syncedPolicies: readonly string[] = REQUIRED_CRAFT_AND_CARE_POLICIES,
): RegistryCompletenessReport {
  const canonicalSet = new Set<string>(CANONICAL_RFC9_CLAUSES);
  const byClause = new Map<string, Rfc9ClauseMapping>();
  const invalidEntries: string[] = [];

  for (const row of registry) {
    if (!canonicalSet.has(row.clause)) {
      invalidEntries.push(`Unknown clause outside CANONICAL_RFC9_CLAUSES: ${row.clause}`);
      continue;
    }
    if (byClause.has(row.clause)) {
      invalidEntries.push(`Duplicate clause entry: ${row.clause}`);
    }
    byClause.set(row.clause, row);
    if (row.disposition === 'reviewed-na') {
      if (!ALLOWED_REVIEWED_NA_CLAUSES.has(row.clause)) {
        invalidEntries.push(`Clause ${row.clause} is NOT an adopted reviewed-na meta-clause (only RFC9-2 and RFC9-52 permitted).`);
      }
    } else if (row.requirements.length === 0 || row.gateId === null) {
      invalidEntries.push(`Enforced/post-v1 clause ${row.clause} missing requirement or release-gate binding.`);
    }
  }

  const unmappedClauses: string[] = [];
  for (const clause of CANONICAL_RFC9_CLAUSES) {
    if (!byClause.has(clause)) {
      unmappedClauses.push(clause);
    }
  }

  const syncedSet = new Set(syncedPolicies);
  const missingPolicies = REQUIRED_CRAFT_AND_CARE_POLICIES.filter((p) => !syncedSet.has(p));

  return {
    ok: unmappedClauses.length === 0 && invalidEntries.length === 0 && missingPolicies.length === 0,
    totalCanonicalClauses: CANONICAL_RFC9_CLAUSES.length,
    mappedCount: CANONICAL_RFC9_CLAUSES.length - unmappedClauses.length,
    unmappedClauses,
    invalidEntries,
    missingPolicies,
  };
}

export interface ContrastPairCheck {
  readonly name: string;
  readonly fg: string;
  readonly bg: string;
  readonly minRatio?: number;
  readonly isLargeOrUi?: boolean;
}

export interface Rfc9ReleaseGateInput {
  readonly equivalence: CrossSurfaceEquivalenceReport;
  readonly accessibilityChecks: {
    readonly keyboardTraversalOk: boolean;
    readonly focusRestorationOk: boolean;
    readonly textualEpistemicLabelsOk: boolean;
    readonly reducedMotionDiscreteOk: boolean;
    readonly pendingConfirmationCancelledOnContextChangeOk: boolean;
    readonly contrastPairs: readonly ContrastPairCheck[];
  };
  readonly layoutDeterminismStabilityOk: boolean;
  readonly proximityBacklogOk: boolean;
  readonly paletteLegendsUnknownsAggregatesOk: boolean;
  readonly antiConflationOk: boolean;
  readonly labelsSec5Ok: boolean;
  readonly motionWalkthroughOk: boolean;
  readonly multiTopologyViewsOk: boolean;
  readonly sourceStoriesOk: boolean;
  readonly deterministicClassifiersOk: boolean;
  readonly speculativeEstimatesOk: boolean;
  readonly historicalDiffOk: boolean;
  readonly clauseRegistry?: readonly Rfc9ClauseMapping[];
  readonly syncedPolicies?: readonly string[];
}

export interface Rfc9ReleaseGateResult {
  readonly ok: boolean;
  readonly gates: readonly { readonly id: Rfc9ReleaseGateId; readonly ok: boolean; readonly detail: string }[];
  readonly failedGateIds: readonly Rfc9ReleaseGateId[];
  readonly registryCompleteness: RegistryCompletenessReport;
}

/**
 * Runs every release-blocking `RFC9-47` & `RFC9-47(a)` gate and fails closed on
 * any single disagreement, empty/sub-AA contrast pairs, or unmapped `RFC9-1..RFC9-57` clause.
 */
export function runRfc9ReleaseGates(input: Rfc9ReleaseGateInput): Rfc9ReleaseGateResult {
  const contrastFailures: string[] = [];
  if (input.accessibilityChecks.contrastPairs.length === 0) {
    contrastFailures.push('contrastPairs must be non-empty (RFC9-48 WCAG AA floor)');
  }
  for (const pair of input.accessibilityChecks.contrastPairs) {
    const wcagFloor = pair.isLargeOrUi === true ? 3.0 : 4.5;
    const requiredRatio = Math.max(wcagFloor, pair.minRatio ?? wcagFloor);
    const ratio = computeWcagContrastRatio(pair.fg, pair.bg);
    if (ratio < requiredRatio) {
      contrastFailures.push(`${pair.name} (${ratio}:1 < ${requiredRatio}:1)`);
    }
  }
  const accessibilityOk =
    input.accessibilityChecks.keyboardTraversalOk &&
    input.accessibilityChecks.focusRestorationOk &&
    input.accessibilityChecks.textualEpistemicLabelsOk &&
    input.accessibilityChecks.reducedMotionDiscreteOk &&
    input.accessibilityChecks.pendingConfirmationCancelledOnContextChangeOk &&
    contrastFailures.length === 0;

  const registryCompleteness = checkRfc9RegistryCompleteness(input.clauseRegistry, input.syncedPolicies);

  const gates: { readonly id: Rfc9ReleaseGateId; readonly ok: boolean; readonly detail: string }[] = [
    {
      id: 'gate-equivalence',
      ok: input.equivalence.ok,
      detail: input.equivalence.ok ? 'RFC9-46 cross-surface equivalence verified.' : input.equivalence.disagreements.join('; '),
    },
    {
      id: 'gate-accessibility',
      ok: accessibilityOk,
      detail: accessibilityOk
        ? 'RFC9-48 keyboard, focus restoration, reduced-motion, confirmation cancel & WCAG AA contrast verified.'
        : `RFC9-48 failure: ${contrastFailures.join(', ') || 'missing keyboard/focus/confirmation guarantee'}`,
    },
    { id: 'gate-layout-determinism-stability', ok: input.layoutDeterminismStabilityOk, detail: 'RFC9-14..17 determinism & append stability' },
    { id: 'gate-proximity-backlog', ok: input.proximityBacklogOk, detail: 'RFC9-9(a)/9(b)/15(b) proximity & backlog partition' },
    { id: 'gate-palette-legends-unknowns-aggregates', ok: input.paletteLegendsUnknownsAggregatesOk, detail: 'RFC9-24..28/42/43 palette, legends, Unknowns & aggregates' },
    { id: 'gate-anti-conflation', ok: input.antiConflationOk, detail: 'RFC9-24/31/32/40/56/57 visual anti-conflation' },
    { id: 'gate-labels-sec5', ok: input.labelsSec5Ok, detail: 'RFC9-29 / SEC-5 plain labels & secret screening' },
    { id: 'gate-motion-walkthrough', ok: input.motionWalkthroughOk, detail: 'RFC9-45/50/51 zero ambient motion, personal highlights & walkthrough gate' },
    { id: 'gate-multi-topology-views', ok: input.multiTopologyViewsOk, detail: 'RFC9-10/11(a)/12 multi-topology city views & lenses' },
    { id: 'gate-source-stories', ok: input.sourceStoriesOk, detail: 'RFC9-53/54 file:line stories & SEC-1/2 boundaries' },
    { id: 'gate-deterministic-classifiers', ok: input.deterministicClassifiersOk, detail: 'RFC9-55 deterministic classifier packages & SEC-4/VIS-4' },
    { id: 'gate-speculative-estimates', ok: input.speculativeEstimatesOk, detail: 'RFC9-56 typed speculative estimates & VIS-6' },
    { id: 'gate-historical-diff', ok: input.historicalDiffOk, detail: 'RFC9-41/57 deterministic commit history, A->B diff & forge provenance' },
    {
      id: 'gate-registry-completeness',
      ok: registryCompleteness.ok,
      detail: registryCompleteness.ok
        ? `RFC9-47(a) complete: ${registryCompleteness.mappedCount}/${registryCompleteness.totalCanonicalClauses} clauses mapped & 16/16 craft-and-care policies synced.`
        : `Unmapped clauses: [${registryCompleteness.unmappedClauses.join(', ')}]; missing policies: [${registryCompleteness.missingPolicies.join(', ')}]; invalid: [${registryCompleteness.invalidEntries.join(', ')}]`,
    },
  ];

  const failedGateIds = gates.filter((g) => !g.ok).map((g) => g.id);
  return {
    ok: failedGateIds.length === 0,
    gates,
    failedGateIds,
    registryCompleteness,
  };
}
