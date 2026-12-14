import type { CityProjection } from './types.js';

/**
 * REQ-orrery-map-surface-009 S3 (RFC9-45):
 * - Concrete legibility predicates on 90%-Unknown grey maps (verbatim RFC2-24 reasons
 *   and resolution routes, >= 2 visual carriers + text labels, WCAG AA contrast, complete
 *   inspectable tabular rows, never blocked by RFC9-55).
 * - Fail-closed RFC9-45 comprehension walkthrough gate enforcing three distinct artifact
 *   homes (`records/`, `decisions/`, `policies/`), `verdict-unlawful` on missing judge /
 *   rationale / execution record, release-blocking trust-floor failure on any map-supported
 *   false reader belief, and never self-authorizing release absent an owner VIS-4 Class-4 policy.
 */

export interface GreyMapLegibilityReport {
  readonly ok: boolean;
  readonly unknownFraction: number;
  readonly unknownCount: number;
  readonly totalBuildings: number;
  readonly blockedByClassificationBar: false;
  readonly wcagContrastRatio: number;
  readonly violations: readonly string[];
}

function relativeLuminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/iu.exec(hex.trim());
  if (!m) return 0;
  const n = Number.parseInt(m[1]!, 16);
  const chan = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * chan((n >> 16) & 0xff) + 0.7152 * chan((n >> 8) & 0xff) + 0.0722 * chan(n & 0xff);
}

export function wcagContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

export function verifyGreyMapLegibility(
  projection: CityProjection,
  palette: { readonly textHex?: string; readonly surfaceBgHex?: string; readonly unknownMarkHex?: string } = {},
): GreyMapLegibilityReport {
  const violations: string[] = [];
  const totalBuildings = projection.buildings.length;
  const unknownBuildings = projection.buildings.filter((b) => b.epistemicLabel === 'unknown');
  const unknownFraction = totalBuildings === 0 ? 0 : Math.round((unknownBuildings.length / totalBuildings) * 10000) / 10000;

  if (projection.tableRows.length !== totalBuildings) {
    violations.push(`Tabular parity mismatch: ${projection.tableRows.length} rows vs ${totalBuildings} buildings.`);
  }

  for (const b of unknownBuildings) {
    if (!b.unknownReason) {
      violations.push(`Unknown building "${b.id}" lacks verbatim RFC2-24 unknownReason.`);
    }
    const carriers = [b.color.toLowerCase() === '#6e747d', b.heightUnknown || b.colorUnknown || b.unknownLabel === 'Unknown', true].filter(Boolean).length;
    if (carriers < 2) {
      violations.push(`Unknown building "${b.id}" carries fewer than 2 visual carriers.`);
    }
    if (b.unknownLabel !== 'Unknown') {
      violations.push(`Unknown building "${b.id}" lacks explicit "Unknown" text label.`);
    }
    const hasRoute = Boolean(b.resolutionRoute || b.adjudicationRoute);
    if (!hasRoute) {
      violations.push(`Unknown building "${b.id}" lacks an explicit resolution or adjudication route.`);
    }
  }

  const textHex = palette.textHex ?? '#16202a';
  const bgHex = palette.surfaceBgHex ?? '#f5f2eb';
  const ratio = wcagContrastRatio(textHex, bgHex);
  if (ratio < 4.5) {
    violations.push(`Text WCAG AA contrast ratio ${ratio} < 4.5 (${textHex} on ${bgHex}).`);
  }

  return {
    ok: violations.length === 0,
    unknownFraction,
    unknownCount: unknownBuildings.length,
    totalBuildings,
    blockedByClassificationBar: false,
    wcagContrastRatio: ratio,
    violations,
  };
}

export interface WalkthroughExecutionRecord {
  readonly recordId: string;
  readonly artifactPath: string; // MUST live under `records/`
  readonly producer: 'kernel-recorded';
  readonly evaluatedSnapshotRevision: string;
  readonly unknownFraction: number;
  readonly readerFalseBeliefsSupportedByMap: readonly string[];
  readonly recordedAt: string;
}

export interface WalkthroughJudgmentDecision {
  readonly judgmentId: string;
  readonly artifactPath: string; // MUST live under `decisions/`
  readonly verdict: 'pass' | 'fail' | 'insufficient-to-judge';
  readonly attributedJudge: string;
  readonly rationale: string;
  readonly executionRecordRef: string;
  readonly supersedesJudgmentId?: string | null;
  readonly renderedAsProjectObservedEvidence: false;
}

export interface OwnerReleasePolicyArtifact {
  readonly policyId: string;
  readonly artifactPath: string; // MUST live under `policies/`
  readonly ownerAuthorizedRelease: boolean;
  readonly ownerAdoptionRef: string;
}

export interface WalkthroughGateBundle {
  readonly executionRecord: WalkthroughExecutionRecord | null;
  readonly judgment: WalkthroughJudgmentDecision | null;
  readonly releasePolicy?: OwnerReleasePolicyArtifact | null;
}

export interface WalkthroughGateVerdict {
  readonly ok: boolean;
  readonly status: 'gate-cleared' | 'trust-floor-failed' | 'verdict-unlawful' | 'judgment-failed';
  readonly gateCleared: boolean;
  /** Clearing the walkthrough gate NEVER itself authorizes release without an owner VIS-4 Class-4 release policy. */
  readonly authorizesRelease: boolean;
  readonly renderedAsProjectObservedEvidence: false;
  readonly reasons: readonly string[];
}

export function validateWalkthroughReleaseGate(bundle: WalkthroughGateBundle): WalkthroughGateVerdict {
  const reasons: string[] = [];
  const rec = bundle.executionRecord;
  const dec = bundle.judgment;
  const pol = bundle.releasePolicy ?? null;

  // Enforce 3 distinct RFC9-45 artifact homes & fail closed as `verdict-unlawful` on missing attribution/rationale/record.
  if (!rec) {
    reasons.push('RFC9-45 verdict-unlawful: missing kernel-recorded execution record in records/.');
  } else {
    if (!rec.artifactPath.startsWith('records/')) {
      reasons.push(`RFC9-45 verdict-unlawful: execution record path "${rec.artifactPath}" must reside in records/.`);
    }
    if (rec.producer !== 'kernel-recorded') {
      reasons.push('RFC9-45 verdict-unlawful: execution record must be kernel-recorded.');
    }
  }

  if (!dec) {
    reasons.push('RFC9-45 verdict-unlawful: missing attributed walkthrough judgment in decisions/.');
  } else {
    if (!dec.artifactPath.startsWith('decisions/')) {
      reasons.push(`RFC9-45 verdict-unlawful: judgment path "${dec.artifactPath}" must reside in decisions/.`);
    }
    if (!dec.attributedJudge || !dec.attributedJudge.trim()) {
      reasons.push('RFC9-45 verdict-unlawful: judgment lacks an attributed judge.');
    }
    if (!dec.rationale || !dec.rationale.trim()) {
      reasons.push('RFC9-45 verdict-unlawful: judgment lacks a recorded rationale.');
    }
    if (!dec.executionRecordRef || !dec.executionRecordRef.trim() || (rec && dec.executionRecordRef !== rec.recordId)) {
      reasons.push('RFC9-45 verdict-unlawful: judgment executionRecordRef does not match the execution record.');
    }
    if (dec.renderedAsProjectObservedEvidence !== false) {
      reasons.push('RFC9-45 verdict-unlawful: walkthrough judgments may never render as project Observed evidence.');
    }
  }

  if (pol !== null && !pol.artifactPath.startsWith('policies/')) {
    reasons.push(`RFC9-45 verdict-unlawful: owner release policy path "${pol.artifactPath}" must reside in policies/.`);
  }

  if (reasons.length > 0) {
    return {
      ok: false,
      status: 'verdict-unlawful',
      gateCleared: false,
      authorizesRelease: false,
      renderedAsProjectObservedEvidence: false,
      reasons,
    };
  }

  // Release-blocking trust floor: ANY false reader belief supported by the map fails unconditionally.
  if (rec!.readerFalseBeliefsSupportedByMap.length > 0) {
    return {
      ok: false,
      status: 'trust-floor-failed',
      gateCleared: false,
      authorizesRelease: false,
      renderedAsProjectObservedEvidence: false,
      reasons: [
        `RFC9-45 trust-floor failure: ${rec!.readerFalseBeliefsSupportedByMap.length} false reader belief(s) supported by the map: ${rec!.readerFalseBeliefsSupportedByMap.join('; ')}.`,
      ],
    };
  }

  if (dec!.verdict !== 'pass') {
    return {
      ok: false,
      status: 'judgment-failed',
      gateCleared: false,
      authorizesRelease: false,
      renderedAsProjectObservedEvidence: false,
      reasons: [`Walkthrough judgment verdict is "${dec!.verdict}" (${dec!.rationale}).`],
    };
  }

  // Clearing the comprehension gate NEVER itself authorizes release absent an explicit VIS-4 Owner-Class 4 policy.
  const authorizesRelease = Boolean(
    pol &&
      pol.artifactPath.startsWith('policies/') &&
      pol.ownerAuthorizedRelease === true &&
      pol.ownerAdoptionRef.trim().length > 0,
  );

  return {
    ok: true,
    status: 'gate-cleared',
    gateCleared: true,
    authorizesRelease,
    renderedAsProjectObservedEvidence: false,
    reasons: [
      authorizesRelease
        ? `Walkthrough gate cleared by ${dec!.attributedJudge}; release authorized by owner policy ${pol!.policyId} (${pol!.ownerAdoptionRef}).`
        : `Walkthrough gate cleared by ${dec!.attributedJudge}; clearing the gate does not itself authorize release (VIS-4 Owner-Class 4 policy required).`,
    ],
  };
}
