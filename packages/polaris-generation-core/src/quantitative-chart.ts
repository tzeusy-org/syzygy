import type { EvidenceAnchor } from './local-render.js';
import type { GenerationSource } from './generation-source.js';

export type QuantitativeReason = 'excluded-content' | 'challenge-suspended' | 'contradicted-pending-adjudication'
  | 'source-uncaptured-or-unreachable' | 'mapping-coverage-absent' | 'reference-unresolvable'
  | 'missing-evidence' | 'no-currency-bound-declared' | 'stale-beyond-currency-bound';
export type QuantitativeSibling = 'dismissed-by-decision' | 'unadopted-draft' | 'editorial-draft';
export interface QuantitativeEvaluation {
  readonly run: string;
  readonly repositoryId: string;
  readonly pin: string;
  readonly draftSha256: string;
  readonly asOf: string;
}
export type QuantitativeHome = { readonly kind: 'overview' } | { readonly kind: 'section' | 'deep-dive'; readonly target: string };
export type QuantitativePartition = { readonly kind: 'root' } | { readonly kind: 'directory'; readonly path: string };
export interface QuantitativeLiteralAnchor {
  readonly kind: 'yaml';
  readonly path: string;
  readonly line: number;
  readonly segments: readonly [string, string];
  readonly objectId: string;
  readonly lineSha256: string;
  readonly evidence: EvidenceAnchor;
}
export interface QuantitativeFactAnchor {
  readonly kind: 'derived-tree-fact';
  readonly scope: QuantitativePartition;
  readonly fact: string;
  readonly rule: 'top-level-unit';
  readonly ruleVersion: 1;
  readonly recordSha256: string;
  readonly policy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string };
  readonly targetState: string;
  readonly currencyBound: 'pinned-revision';
}
export type QuantitativeAnchor = QuantitativeLiteralAnchor | QuantitativeFactAnchor
  | { readonly kind: 'estimate-claim'; readonly claim: string; readonly partition?: QuantitativeFactAnchor };

/** The ordinary source piece that can furnish the exact immutable link for this literal. */
export function quantitativeLiteralSource(sources: readonly GenerationSource[], anchor: QuantitativeLiteralAnchor): GenerationSource | undefined {
  const fragment = anchor.evidence.fragment;
  return sources.find((source) => !source.exclusion.excluded && source.classificationBasis === 'body' && source.spans.length > 0
    && source.path === anchor.path && source.objectId === anchor.objectId && source.revision === anchor.evidence.targetState
    && (source.segment === undefined || fragment !== null && source.segment.start <= fragment.start && source.segment.end >= fragment.end));
}

export const QUANTITATIVE_TIERS = ['gate-backed', 'report-fact', 'reduced-fidelity', 'asserted-by-worker', 'declared-only', 'suspended'] as const;
export type QuantitativeTier = typeof QUANTITATIVE_TIERS[number];
export const QUANTITATIVE_SIBLINGS = ['dismissed-by-decision', 'unadopted-draft', 'editorial-draft'] as const;
export type QuantitativeFreshness = 'current-pinned-evaluation' | 'as-of-evaluation' | 'stale' | 'unknown';
export interface QuantitativeMarking {
  readonly label: 'observed' | 'inferred' | 'unknown';
  readonly tier: QuantitativeTier | null;
  readonly reason: QuantitativeReason | null;
  readonly freshness: QuantitativeFreshness;
  readonly sibling: QuantitativeSibling | null;
  readonly challengePending: boolean;
}
export type QuantitativeMark = QuantitativeMarking & { readonly id: string; readonly sample: string; readonly series: string } & (
  | { readonly state: 'available'; readonly amount: string; readonly basis: 'computed' | 'authored'; readonly anchor: QuantitativeAnchor }
  | { readonly state: 'unavailable' }
);
export type QuantitativePosition =
  | { readonly state: 'categorical' }
  | { readonly state: 'inferred'; readonly coordinate: string }
  | { readonly state: 'unavailable'; readonly reason: QuantitativeReason };
export interface QuantitativeComposition {
  readonly labels: Readonly<Record<QuantitativeMarking['label'], number>>;
  readonly tiers: Readonly<Record<QuantitativeTier | 'untiered', number>>;
  readonly reasons: Readonly<Partial<Record<QuantitativeReason, number>>>;
  readonly freshness: Readonly<Record<QuantitativeFreshness, number>>;
  readonly siblings: Readonly<Record<QuantitativeSibling, number>>;
  readonly challengePending: number;
}
export interface QuantitativeEndpoint {
  readonly id: string;
  readonly amount: string;
  readonly label: 'observed' | 'inferred';
  readonly members: readonly { readonly mark: string; readonly start: string; readonly end: string }[];
  readonly memberCount: number;
  readonly composition: QuantitativeComposition;
}
export type QuantitativeStack =
  | { readonly sample: string; readonly expectedSlots: number; readonly state: 'available';
      readonly positive: QuantitativeEndpoint | null; readonly negative: QuantitativeEndpoint | null }
  | { readonly sample: string; readonly expectedSlots: number; readonly state: 'unavailable';
      readonly cause: { readonly kind: 'member'; readonly mark: string; readonly reason: QuantitativeReason }
        | { readonly kind: 'overlap'; readonly reason: 'mapping-coverage-absent' } | { readonly kind: 'bounds' } };
export interface QuantitativeChart {
  readonly id: string;
  readonly kind: 'bar' | 'stacked-bar' | 'line';
  readonly home: QuantitativeHome;
  readonly selection: { readonly figure: string; readonly home: QuantitativeHome };
  readonly title: string;
  readonly question: string;
  readonly measure: string;
  readonly unit: 'ms' | 'retries' | 'bytes' | 'files';
  readonly population: string | null;
  readonly axis: { readonly kind: 'categorical' } | { readonly kind: 'numeric'; readonly unit: 'ordinal-index' | 'ms' | 'bytes' | 'files'; readonly basis: 'authored-reference' };
  readonly samples: readonly { readonly id: string; readonly label: string; readonly position: QuantitativePosition }[];
  readonly series: readonly { readonly id: string; readonly label: string }[];
  readonly marks: readonly QuantitativeMark[];
  readonly unknownReasons: Readonly<Partial<Record<QuantitativeReason, number>>>;
  readonly segments: readonly { readonly id: string; readonly series: string; readonly from: string; readonly to: string }[];
  readonly stacks: readonly QuantitativeStack[];
}
export const QUANTITATIVE_PRESENTATION = {
  provenance: 'chart-curated', role: 'presentation-artifact', citation: 'non-citable', surfaceState: 'editorial-draft',
} as const;

export interface QuantitativeCharts extends Readonly<typeof QUANTITATIVE_PRESENTATION> {
  readonly format: 'polaris-dossier-quantitative-charts/1';
  readonly evaluation: QuantitativeEvaluation;
  readonly figures: readonly QuantitativeChart[];
}

export const QUANTITATIVE_MAX_SAMPLES = 12;

/** The nominal drawing at 13 CSS pixels. A narrower column uses the wrapping text geometry. */
export const quantitativeFigureWidth = (samples: number): number => 76 + 80 * samples;
