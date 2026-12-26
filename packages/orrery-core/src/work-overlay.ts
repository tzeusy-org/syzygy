import type {
  Cap1ChainState,
  CityBuilding,
  FreshnessState,
  NormalizedWorkState,
  OrrerySnapshot,
  RenderedProposal,
} from './types.js';

/**
 * REQ-orrery-map-surface-007:
 * - Single-lens exclusivity (`validateActiveLensSelection`)
 * - Categorical freshness/staleness overlay (never binds measured lens channels)
 * - Categorical work/construction overlay consuming BOTH RFC 0008 work-state fields
 *   verbatim (`normalizedWorkState` + all 6 `RFC2-18` `reconciliationChainState` values)
 *   with pairwise-distinct visual specs and strict isolation from RFC9-56 estimates.
 */

export interface LensExclusivityResult {
  readonly ok: boolean;
  readonly activeLens: string | null;
  readonly error: string | null;
}

export function validateActiveLensSelection(activeLenses: readonly string[]): LensExclusivityResult {
  const deduped = [...new Set(activeLenses.map((l) => l.trim()).filter(Boolean))];
  if (deduped.length === 0) {
    return {
      ok: false,
      activeLens: null,
      error: 'RFC9-31 fail-closed: exactly one lens must be active at a time (0 supplied).',
    };
  }
  if (deduped.length > 1) {
    return {
      ok: false,
      activeLens: null,
      error: `RFC9-31 fail-closed: only one lens may be active simultaneously (received: ${deduped.join(', ')}).`,
    };
  }
  return { ok: true, activeLens: deduped[0]!, error: null };
}

export interface FreshnessOverlayItem {
  readonly buildingId: string;
  readonly freshness: FreshnessState;
  readonly ageLabel: string;
  readonly chromaMultiplier: number;
  readonly consumesMeasuredChannel: false;
}

export interface FreshnessOverlayProjection {
  readonly overlayId: 'freshness-staleness';
  readonly consumesMeasuredChannel: false;
  readonly suppressedByLensSwitch: false;
  readonly evaluationAsOf: string;
  readonly counts: Readonly<Record<FreshnessState, number>>;
  readonly items: readonly FreshnessOverlayItem[];
}

export function buildFreshnessOverlay(
  snapshot: OrrerySnapshot,
  buildings: readonly CityBuilding[],
): FreshnessOverlayProjection {
  const counts: Record<FreshnessState, number> = { fresh: 0, stale: 0, broken: 0, superseded: 0 };
  const items: FreshnessOverlayItem[] = buildings.map((b) => {
    counts[b.freshness] += 1;
    return {
      buildingId: b.id,
      freshness: b.freshness,
      ageLabel:
        b.freshness === 'stale'
          ? `Stale (as-of ${snapshot.evaluation.asOfInstant})`
          : b.freshness === 'broken'
            ? `Broken observer (last-good at ${snapshot.evaluation.snapshotRevision})`
            : b.freshness === 'superseded'
              ? `Superseded historical (${snapshot.evaluation.snapshotRevision})`
              : `Fresh (${snapshot.evaluation.asOfInstant})`,
      chromaMultiplier: b.freshness === 'stale' ? 0.2 : 1.0,
      consumesMeasuredChannel: false,
    };
  });
  return {
    overlayId: 'freshness-staleness',
    consumesMeasuredChannel: false,
    suppressedByLensSwitch: false,
    evaluationAsOf: snapshot.evaluation.asOfInstant,
    counts,
    items,
  };
}

export type ChainStateCategory =
  | 'merged'
  | 'reconciliation-pending'
  | 'reconciled'
  | 'unsatisfied'
  | 'contradiction-raised'
  | 'unknown';

export interface ChainVisualSpec {
  readonly category: ChainStateCategory;
  readonly mark: string;
  readonly color: string;
  readonly legendLabel: string;
  readonly tabularPrefix: string;
  readonly turnsBuildingGreen: false;
}

/**
 * Pairwise-distinct marks, colors, legends, and tabular column encodings for ALL
 * SIX verbatim RFC2-18 reconciliation chain states (RFC2-17, RFC2-18, REQ-007 S2).
 */
export const RFC2_18_CHAIN_VISUAL_SPECS: Readonly<Record<ChainStateCategory, ChainVisualSpec>> = {
  merged: {
    category: 'merged',
    mark: 'chevron-merged-badge',
    color: '#34789c',
    legendLabel: 'merged (awaiting reconciliation trigger — never green)',
    tabularPrefix: 'merged',
    turnsBuildingGreen: false,
  },
  'reconciliation-pending': {
    category: 'reconciliation-pending',
    mark: 'hourglass-pending-ring',
    color: '#b5842e',
    legendLabel: 'reconciliation-pending (scaffolding removed; awaiting evaluation — never green)',
    tabularPrefix: 'reconciliation-pending',
    turnsBuildingGreen: false,
  },
  reconciled: {
    category: 'reconciled',
    mark: 'seal-eval-stamp',
    color: '#3a7a6c',
    legendLabel: 'reconciled@E (reconciled against named evaluation E)',
    tabularPrefix: 'reconciled@',
    turnsBuildingGreen: false,
  },
  unsatisfied: {
    category: 'unsatisfied',
    mark: 'open-gap-diamond',
    color: '#bf5a46',
    legendLabel: 'unsatisfied (gap remains after reconciliation)',
    tabularPrefix: 'unsatisfied',
    turnsBuildingGreen: false,
  },
  'contradiction-raised': {
    category: 'contradiction-raised',
    mark: 'split-conflict-triangle',
    color: '#9e3b5c',
    legendLabel: 'contradiction-raised (competing claims pending adjudication)',
    tabularPrefix: 'contradiction-raised',
    turnsBuildingGreen: false,
  },
  unknown: {
    category: 'unknown',
    mark: 'hatched-question-plate',
    color: '#6e747d',
    legendLabel: 'Unknown(reason) (reconciliation state undetermined with RFC2-24 reason)',
    tabularPrefix: 'Unknown(',
    turnsBuildingGreen: false,
  },
};

export function classifyChainState(state: Cap1ChainState): ChainStateCategory {
  if (state === 'merged') return 'merged';
  if (state === 'reconciliation-pending') return 'reconciliation-pending';
  // RFC2-16 / RFC2-18: `reconciled@E` requires a non-empty evaluation identity E.
  if (/^reconciled@\S+$/u.test(state)) return 'reconciled';
  if (state === 'unsatisfied') return 'unsatisfied';
  if (state === 'contradiction-raised') return 'contradiction-raised';
  return 'unknown';
}

export function auditChainVisualSpecs(
  specsMap: Readonly<Record<ChainStateCategory, ChainVisualSpec>> = RFC2_18_CHAIN_VISUAL_SPECS,
): { readonly ok: boolean; readonly violations: readonly string[] } {
  const violations: string[] = [];
  const specs = Object.values(specsMap);
  const marks = new Set<string>();
  const colors = new Set<string>();
  const labels = new Set<string>();
  for (const s of specs) {
    if (marks.has(s.mark)) violations.push(`Duplicate chain mark: ${s.mark}`);
    marks.add(s.mark);
    if (colors.has(s.color)) violations.push(`Duplicate chain color: ${s.color}`);
    colors.add(s.color);
    if (labels.has(s.legendLabel)) violations.push(`Duplicate chain legendLabel: ${s.legendLabel}`);
    labels.add(s.legendLabel);
  }
  if (specs.length !== 6) violations.push(`Expected 6 RFC2-18 chain visual specs, got ${specs.length}`);
  return { ok: violations.length === 0, violations };
}

export interface ExecutionWorkOverlayRecord {
  readonly workId: string;
  readonly targetId: string;
  readonly districtId: string | null;
  readonly normalizedWorkState: NormalizedWorkState;
  readonly reconciliationChainState: Cap1ChainState;
}

export interface RenderedWorkOverlayItem {
  readonly workId: string;
  readonly targetId: string;
  readonly districtId: string | null;
  readonly normalizedWorkState: NormalizedWorkState;
  readonly reconciliationChainState: Cap1ChainState;
  readonly chainCategory: ChainStateCategory;
  readonly chainVisual: ChainVisualSpec;
  /** True ONLY while work is live (`in-progress`); removed on completion (`merged`, `closed-unmerged`). */
  readonly scaffoldingVisible: boolean;
  /** Trinary scaffolding posture separating active scaffolding, absent scaffolding, and state-local absence (`state-undetermined`). */
  readonly scaffoldingState: 'active' | 'absent' | 'state-undetermined';
  /** Distinct state-local absence indicator (`state-undetermined` !== Unknown && !== absent scaffolding). */
  readonly workStateAbsenceMarker: 'state-undetermined' | null;
  /** Work completion NEVER turns any building green (VIS-2, RFC9-32). */
  readonly turnsBuildingGreen: false;
  readonly consumesMeasuredChannel: false;
  readonly tabularWorkColumn: string;
  readonly tabularChainColumn: string;
}

export interface WorkConstructionOverlayProjection {
  readonly overlayId: 'work-construction';
  readonly consumesMeasuredChannel: false;
  readonly suppressedByLensSwitch: false;
  readonly speculativeEstimateIsolated: true;
  readonly activeSpeculativeProposalId: string | null;
  readonly items: readonly RenderedWorkOverlayItem[];
  readonly countsByNormalizedWorkState: Readonly<Record<NormalizedWorkState, number>>;
  readonly countsByChainCategory: Readonly<Record<ChainStateCategory, number>>;
  readonly legendEntries: readonly ChainVisualSpec[];
}

export function buildWorkConstructionOverlay(
  records: readonly ExecutionWorkOverlayRecord[],
  activeSpeculativeProposal?: RenderedProposal | null,
): WorkConstructionOverlayProjection {
  const countsByNormalizedWorkState: Record<NormalizedWorkState, number> = {
    'in-progress': 0,
    merged: 0,
    'closed-unmerged': 0,
    'state-undetermined': 0,
  };
  const countsByChainCategory: Record<ChainStateCategory, number> = {
    merged: 0,
    'reconciliation-pending': 0,
    reconciled: 0,
    unsatisfied: 0,
    'contradiction-raised': 0,
    unknown: 0,
  };

  // Clone defensively so RFC9-56 speculative estimates can never mutate RFC 0008 Execution work records.
  const items: RenderedWorkOverlayItem[] = records.map((rec) => {
    const chainCategory = classifyChainState(rec.reconciliationChainState);
    const chainVisual = RFC2_18_CHAIN_VISUAL_SPECS[chainCategory];
    countsByNormalizedWorkState[rec.normalizedWorkState] += 1;
    countsByChainCategory[chainCategory] += 1;

    return {
      workId: rec.workId,
      targetId: rec.targetId,
      districtId: rec.districtId,
      normalizedWorkState: rec.normalizedWorkState,
      reconciliationChainState: rec.reconciliationChainState,
      chainCategory,
      chainVisual,
      scaffoldingVisible: rec.normalizedWorkState === 'in-progress',
      scaffoldingState:
        rec.normalizedWorkState === 'in-progress'
          ? 'active'
          : rec.normalizedWorkState === 'state-undetermined'
            ? 'state-undetermined'
            : 'absent',
      workStateAbsenceMarker: rec.normalizedWorkState === 'state-undetermined' ? 'state-undetermined' : null,
      turnsBuildingGreen: false,
      consumesMeasuredChannel: false,
      tabularWorkColumn: rec.normalizedWorkState,
      tabularChainColumn: rec.reconciliationChainState,
    };
  });

  return {
    overlayId: 'work-construction',
    consumesMeasuredChannel: false,
    suppressedByLensSwitch: false,
    speculativeEstimateIsolated: true,
    activeSpeculativeProposalId: activeSpeculativeProposal?.id ?? null,
    items,
    countsByNormalizedWorkState,
    countsByChainCategory,
    legendEntries: Object.values(RFC2_18_CHAIN_VISUAL_SPECS),
  };
}
