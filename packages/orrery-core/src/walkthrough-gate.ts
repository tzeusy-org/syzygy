import { normalizeRepoPath } from './resolver.js';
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

function parseHexRgb(hex: string): { readonly r: number; readonly g: number; readonly b: number } | null {
  const m = /^#([0-9a-f]{6})$/iu.exec(hex.trim());
  if (!m) return null;
  const n = Number.parseInt(m[1]!, 16);
  return { r: ((n >> 16) & 0xff) / 255, g: ((n >> 8) & 0xff) / 255, b: (n & 0xff) / 255 };
}

function relativeLuminance(hex: string): number | null {
  const rgb = parseHexRgb(hex);
  if (!rgb) return null;
  const chan = (s: number) => (s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
  return 0.2126 * chan(rgb.r) + 0.7152 * chan(rgb.g) + 0.0722 * chan(rgb.b);
}

export function wcagContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  if (l1 === null || l2 === null) return 0;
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
  const tableRowById = new Map(projection.tableRows.map((r) => [r.buildingId, r]));

  for (const b of unknownBuildings) {
    if (!b.unknownReason) {
      violations.push(`Unknown building "${b.id}" lacks verbatim RFC2-24 unknownReason.`);
    }
    const rgb = parseHexRgb(b.color);
    if (!rgb) {
      violations.push(`Unknown building "${b.id}" has invalid hex color "${b.color}".`);
    } else if (rgb.g > rgb.r + 0.08 && rgb.g > rgb.b + 0.05) {
      violations.push(`Unknown building "${b.id}" uses forbidden verification-green color "${b.color}" (VIS-2).`);
    }
    // Require >= 2 genuine non-text visual carriers (neutral Unknown slate + hatched/stub channel marker or suspended/declared-only tier).
    const visualCarriers = [
      b.color.toLowerCase() === '#6e747d',
      b.heightUnknown || b.colorUnknown,
      b.renderingTier === 'suspended' || b.renderingTier === 'declared-only',
    ].filter(Boolean).length;
    if (visualCarriers < 2) {
      violations.push(`Unknown building "${b.id}" carries fewer than 2 visual carriers (${visualCarriers}).`);
    }
    if (b.unknownLabel !== 'Unknown') {
      violations.push(`Unknown building "${b.id}" lacks explicit "Unknown" text label.`);
    }
    const hasRoute = Boolean(b.resolutionRoute || b.adjudicationRoute);
    if (!hasRoute) {
      violations.push(`Unknown building "${b.id}" lacks an explicit resolution or adjudication route.`);
    }
    const row = tableRowById.get(b.id);
    if (!row) {
      violations.push(`Unknown building "${b.id}" is missing from tableRows (RFC9-46 parity).`);
    } else {
      if (row.epistemicLabel !== 'unknown' || row.unknownReason !== b.unknownReason) {
        violations.push(`Tabular row for "${b.id}" disagrees on epistemicLabel/unknownReason with canvas building.`);
      }
      if (row.unknownLabel !== 'Unknown') {
        violations.push(`Tabular row for "${b.id}" lacks explicit "Unknown" label.`);
      }
    }
  }

  const textHex = palette.textHex ?? '#16202a';
  const bgHex = palette.surfaceBgHex ?? '#f5f2eb';
  const unknownMarkHex = palette.unknownMarkHex ?? '#6e747d';
  const ratio = wcagContrastRatio(textHex, bgHex);
  if (ratio < 4.5) {
    violations.push(`Text WCAG AA contrast ratio ${ratio} < 4.5 (${textHex} on ${bgHex}).`);
  }
  const markRatio = wcagContrastRatio(unknownMarkHex, bgHex);
  if (markRatio < 3.0) {
    violations.push(`Unknown mark non-text WCAG AA contrast ratio ${markRatio} < 3.0 (${unknownMarkHex} on ${bgHex}).`);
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
  readonly judgeRole?: 'owner' | 'delegate' | 'agent';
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
  /** Optional explicit owner-adopted delegation list of non-owner judges permitted to judge walkthroughs (RFC9-45). */
  readonly eligibleJudges?: readonly string[];
}

export interface WalkthroughGateBundle {
  readonly executionRecord: WalkthroughExecutionRecord | null;
  readonly judgment: WalkthroughJudgmentDecision | null;
  readonly releasePolicy?: OwnerReleasePolicyArtifact | null;
  /** Optional set of judgment IDs already superseded by a later recorded judgment (RFC9-45). */
  readonly supersededJudgmentIds?: readonly string[];
}

function isSafeArtifactUnderRoot(rawPath: string, root: 'records' | 'decisions' | 'policies'): boolean {
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.includes('\\') || trimmed.includes('..') || trimmed.startsWith('/') || trimmed.endsWith('/')) {
    return false;
  }
  const normalized = normalizeRepoPath(trimmed);
  if (!normalized) return false;
  return normalized.startsWith(`${root}/`) && normalized.length > root.length + 1;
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

  // Enforce 3 distinct RFC9-45 artifact homes & fail closed as `verdict-unlawful` on missing attribution/rationale/record/owner-judge.
  if (!rec) {
    reasons.push('RFC9-45 verdict-unlawful: missing kernel-recorded execution record in records/.');
  } else {
    if (!isSafeArtifactUnderRoot(rec.artifactPath, 'records')) {
      reasons.push(`RFC9-45 verdict-unlawful: execution record path "${rec.artifactPath}" must reside as a concrete file under records/.`);
    }
    if (rec.producer !== 'kernel-recorded') {
      reasons.push('RFC9-45 verdict-unlawful: execution record must be kernel-recorded.');
    }
    if (!rec.recordId || !rec.recordId.trim()) {
      reasons.push('RFC9-45 verdict-unlawful: execution record lacks non-empty recordId.');
    }
    if (!rec.evaluatedSnapshotRevision || !rec.evaluatedSnapshotRevision.trim()) {
      reasons.push('RFC9-45 verdict-unlawful: execution record lacks evaluatedSnapshotRevision.');
    }
    if (!rec.recordedAt || !rec.recordedAt.trim() || !Number.isFinite(Date.parse(rec.recordedAt))) {
      reasons.push('RFC9-45 verdict-unlawful: execution record lacks valid recordedAt timestamp.');
    }
  }

  if (pol !== null && !isSafeArtifactUnderRoot(pol.artifactPath, 'policies')) {
    reasons.push(`RFC9-45 verdict-unlawful: owner release policy path "${pol.artifactPath}" must reside as a concrete file under policies/.`);
  }

  if (!dec) {
    reasons.push('RFC9-45 verdict-unlawful: missing attributed walkthrough judgment in decisions/.');
  } else {
    if (!isSafeArtifactUnderRoot(dec.artifactPath, 'decisions')) {
      reasons.push(`RFC9-45 verdict-unlawful: judgment path "${dec.artifactPath}" must reside as a concrete file under decisions/.`);
    }
    if (!dec.judgmentId || !dec.judgmentId.trim()) {
      reasons.push('RFC9-45 verdict-unlawful: judgment lacks non-empty judgmentId.');
    }
    if (!dec.attributedJudge || !dec.attributedJudge.trim()) {
      reasons.push('RFC9-45 verdict-unlawful: judgment lacks an attributed judge.');
    } else {
      const judge = dec.attributedJudge.trim();
      const isOwnerJudge = dec.judgeRole === 'owner' || (dec.judgeRole === undefined && /^owner(?::|$)/iu.test(judge));
      const delegatedEligible =
        pol !== null &&
        isSafeArtifactUnderRoot(pol.artifactPath, 'policies') &&
        pol.ownerAdoptionRef.trim().length > 0 &&
        (pol.eligibleJudges ?? []).includes(judge);
      if (!isOwnerJudge && !delegatedEligible) {
        reasons.push(
          `RFC9-45 verdict-unlawful: judge "${judge}" is not the owner and no valid policy in policies/ delegates walkthrough judging to them.`,
        );
      }
    }
    if (!dec.rationale || !dec.rationale.trim()) {
      reasons.push('RFC9-45 verdict-unlawful: judgment lacks a recorded rationale.');
    }
    if (!dec.executionRecordRef || !dec.executionRecordRef.trim() || (rec && dec.executionRecordRef !== rec.recordId)) {
      reasons.push('RFC9-45 verdict-unlawful: judgment executionRecordRef does not match the execution record.');
    }
    if (dec.supersedesJudgmentId && dec.supersedesJudgmentId.trim() === dec.judgmentId.trim()) {
      reasons.push('RFC9-45 verdict-unlawful: judgment cannot supersede itself.');
    }
    if ((bundle.supersededJudgmentIds ?? []).includes(dec.judgmentId.trim())) {
      reasons.push(`RFC9-45 verdict-unlawful: judgment "${dec.judgmentId}" has already been superseded.`);
    }
    if (dec.renderedAsProjectObservedEvidence !== false) {
      reasons.push('RFC9-45 verdict-unlawful: walkthrough judgments may never render as project Observed evidence.');
    }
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
      isSafeArtifactUnderRoot(pol.artifactPath, 'policies') &&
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
