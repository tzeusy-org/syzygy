import { normalizeRepoPath } from './resolver.js';
import { screenTextFailClosed } from './sec5-screen.js';
import type { CityProjection } from './types.js';

/**
 * REQ-orrery-map-surface-009 S3 (RFC9-45, syzygy-ebpy.2):
 * - Concrete legibility predicates on 90%-Unknown grey maps (verbatim RFC2-24 reasons
 *   and resolution routes, >= 2 visual carriers + text labels, WCAG AA contrast, complete
 *   inspectable tabular rows, never blocked by RFC9-55).
 * - Fail-closed RFC9-45 comprehension walkthrough gate enforcing:
 *   1. Three distinct artifact homes (`records/`, `decisions/`, `policies/`),
 *   2. All RFC9-45 item 1 execution-record fields and item 2 judgment fields (including
 *      multi-record `executionRecordRefs`, `scope`, and `instant`),
 *   3. Verified owner principal and verified owner-adoption checks (never trusting
 *      self-asserted `judgeRole === 'owner'`, `owner:` prefixes, or arbitrary ref strings),
 *   4. Release-blocking trust-floor failure on any map-supported false reader belief,
 *   5. `authorizesRelease` is unconditionally `false` — clearing the walkthrough gate
 *      NEVER itself authorizes a Syzygy release (RFC9-45:276, NG-10).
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

export interface WalkthroughParticipant {
  readonly id: string;
  readonly role: 'reader' | 'judge' | 'observer';
  readonly familiarity: 'new-to-project' | 'familiar';
}

export type WalkthroughScenarioContext = 'base' | 'proposed' | 'historical';

/**
 * RFC9-45 item 1 (`records/`): kernel-recorded comprehension walkthrough execution record.
 */
export interface WalkthroughExecutionRecord {
  readonly recordId: string;
  readonly artifactPath: string; // MUST live under `records/`
  readonly producer: 'kernel-recorded';
  readonly project: string;
  readonly surface: string;
  readonly participants: readonly WalkthroughParticipant[];
  readonly captureSubmissionIds: readonly string[];
  readonly evaluatedSnapshotRevision: string;
  readonly evaluationAsOfInstant: string;
  readonly layoutVersion: string;
  readonly layoutBaselineDigest: string;
  readonly scenarioContext: WalkthroughScenarioContext;
  readonly lens: string;
  readonly declaredFilterNarrowingScope: string;
  readonly unknownFraction: number;
  readonly readerFalseBeliefsSupportedByMap: readonly string[];
  readonly recordedAt: string;
}

/**
 * RFC9-45 item 2 (`decisions/`): attributed walkthrough judgment decision.
 * Never rendered as Observed and never project evidence.
 */
export interface WalkthroughJudgmentDecision {
  readonly judgmentId: string;
  readonly artifactPath: string; // MUST live under `decisions/`
  readonly verdict: 'pass' | 'fail' | 'insufficient-to-judge';
  readonly attributedJudge: string;
  readonly rationale: string;
  /** Supports single- and multi-subject (e.g. two-repo V0) walkthroughs (RFC9-45 item 2). */
  readonly executionRecordRefs: readonly string[];
  readonly scope: string;
  readonly instant: string;
  readonly supersedesJudgmentId?: string | null;
  readonly renderedAsProjectObservedEvidence: false;
}

/**
 * RFC9-45 item 3 (`policies/`): standing owner-adopted walkthrough release policy.
 * Never carries a release-authorization flag — clearing the walkthrough gate never
 * itself authorizes a Syzygy release (RFC9-45:276, NG-10).
 */
export interface OwnerReleasePolicyArtifact {
  readonly policyId: string;
  readonly artifactPath: string; // MUST live under `policies/`
  readonly ownerAdoptionRef: string;
  /** Optional explicit owner-adopted delegation list of non-owner judges permitted to judge walkthroughs (RFC9-45). */
  readonly eligibleJudges?: readonly string[];
  readonly freshnessScopeRules?: string;
}

export interface WalkthroughGateBundle {
  readonly executionRecords: readonly WalkthroughExecutionRecord[];
  readonly judgment: WalkthroughJudgmentDecision | null;
  readonly releasePolicy?: OwnerReleasePolicyArtifact | null;
  /** Verified owner principal identifiers supplied by the caller from authenticated governance state (never self-asserted). */
  readonly verifiedOwnerPrincipals: readonly string[];
  /** Verified owner decision/adoption IDs from `.syzygy/governance/decisions/` (required for policy-delegated judges). */
  readonly verifiedOwnerAdoptionRefs?: readonly string[];
  /** Optional set of judgment IDs already superseded by a later recorded judgment (RFC9-45). */
  readonly supersededJudgmentIds?: readonly string[];
}

const VALID_SCENARIO_CONTEXTS = new Set<WalkthroughScenarioContext>(['base', 'proposed', 'historical']);
const VALID_PARTICIPANT_ROLES = new Set<WalkthroughParticipant['role']>(['reader', 'judge', 'observer']);
const VALID_FAMILIARITIES = new Set<WalkthroughParticipant['familiarity']>(['new-to-project', 'familiar']);

function isSafeArtifactUnderRoot(rawPath: string, root: 'records' | 'decisions' | 'policies'): boolean {
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.includes('\\') || trimmed.includes('..') || trimmed.startsWith('/') || trimmed.endsWith('/')) {
    return false;
  }
  const normalized = normalizeRepoPath(trimmed);
  if (!normalized) return false;
  return normalized.startsWith(`${root}/`) && normalized.length > root.length + 1;
}

function isValidIsoTimestamp(value: string | undefined): boolean {
  if (!value || !value.trim()) return false;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(value.trim())) {
    return false;
  }
  return Number.isFinite(Date.parse(value));
}

function validateExecutionRecordFields(rec: WalkthroughExecutionRecord, reasons: string[]): void {
  const label = rec.recordId?.trim() || '(unnamed-record)';
  if (!isSafeArtifactUnderRoot(rec.artifactPath, 'records')) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" path "${rec.artifactPath}" must reside as a concrete file under records/.`);
  }
  if (rec.producer !== 'kernel-recorded') {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" must be kernel-recorded.`);
  }
  if (!rec.recordId || !rec.recordId.trim()) {
    reasons.push('RFC9-45 verdict-unlawful: execution record lacks non-empty recordId.');
  }
  if (!rec.project || !rec.project.trim()) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" lacks project identifier.`);
  }
  if (!rec.surface || !rec.surface.trim()) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" lacks surface identifier.`);
  }
  if (!Array.isArray(rec.participants) || rec.participants.length === 0) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" lacks participants list.`);
  } else {
    for (const p of rec.participants) {
      if (!p || !p.id?.trim() || !VALID_PARTICIPANT_ROLES.has(p.role) || !VALID_FAMILIARITIES.has(p.familiarity)) {
        reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" contains invalid participant entry.`);
        break;
      }
    }
  }
  if (!Array.isArray(rec.captureSubmissionIds) || rec.captureSubmissionIds.length === 0 || rec.captureSubmissionIds.some((id) => !id?.trim())) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" lacks non-empty captureSubmissionIds.`);
  }
  if (!rec.evaluatedSnapshotRevision || !rec.evaluatedSnapshotRevision.trim()) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" lacks evaluatedSnapshotRevision.`);
  }
  if (!isValidIsoTimestamp(rec.evaluationAsOfInstant)) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" lacks valid ISO evaluationAsOfInstant.`);
  }
  if (!rec.layoutVersion || !rec.layoutVersion.trim()) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" lacks layoutVersion.`);
  }
  if (!rec.layoutBaselineDigest || !rec.layoutBaselineDigest.trim()) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" lacks layoutBaselineDigest.`);
  }
  if (!VALID_SCENARIO_CONTEXTS.has(rec.scenarioContext)) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" has invalid scenarioContext (must be base | proposed | historical).`);
  }
  if (!rec.lens || !rec.lens.trim()) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" lacks lens.`);
  }
  if (!rec.declaredFilterNarrowingScope || !rec.declaredFilterNarrowingScope.trim()) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" lacks declaredFilterNarrowingScope.`);
  }
  if (!Number.isFinite(rec.unknownFraction) || rec.unknownFraction < 0 || rec.unknownFraction > 1) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" has out-of-range unknownFraction.`);
  }
  if (!Array.isArray(rec.readerFalseBeliefsSupportedByMap)) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" lacks readerFalseBeliefsSupportedByMap array.`);
  }
  if (!isValidIsoTimestamp(rec.recordedAt)) {
    reasons.push(`RFC9-45 verdict-unlawful: execution record "${label}" lacks valid ISO recordedAt timestamp.`);
  }
}

/**
 * Pure deterministic builder for kernel-recorded `records/` walkthrough execution artifacts
 * (`RFC9-45` item 1, `SEC-5` fail-closed text screening).
 */
export function buildKernelWalkthroughExecutionRecord(
  input: Omit<WalkthroughExecutionRecord, 'producer'>,
): { readonly ok: true; readonly record: WalkthroughExecutionRecord } | { readonly ok: false; readonly errors: readonly string[] } {
  const candidate: WalkthroughExecutionRecord = {
    ...input,
    producer: 'kernel-recorded',
    recordId: input.recordId.trim(),
    artifactPath: input.artifactPath.trim(),
    project: input.project.trim(),
    surface: input.surface.trim(),
    participants: input.participants.map((p) => ({
      id: p.id.trim(),
      role: p.role,
      familiarity: p.familiarity,
    })),
    captureSubmissionIds: input.captureSubmissionIds.map((id) => id.trim()),
    evaluatedSnapshotRevision: input.evaluatedSnapshotRevision.trim(),
    evaluationAsOfInstant: input.evaluationAsOfInstant.trim(),
    layoutVersion: input.layoutVersion.trim(),
    layoutBaselineDigest: input.layoutBaselineDigest.trim(),
    lens: input.lens.trim(),
    declaredFilterNarrowingScope: input.declaredFilterNarrowingScope.trim(),
    readerFalseBeliefsSupportedByMap: input.readerFalseBeliefsSupportedByMap.map((b) => b.trim()).filter(Boolean),
    recordedAt: input.recordedAt.trim(),
  };

  const errors: string[] = [];
  validateExecutionRecordFields(candidate, errors);

  // SEC-5 fail-closed screening across every free-text field before persisting to records/
  const textFields: readonly [string, string][] = [
    ['recordId', candidate.recordId],
    ['artifactPath', candidate.artifactPath],
    ['project', candidate.project],
    ['surface', candidate.surface],
    ['evaluatedSnapshotRevision', candidate.evaluatedSnapshotRevision],
    ['layoutVersion', candidate.layoutVersion],
    ['layoutBaselineDigest', candidate.layoutBaselineDigest],
    ['lens', candidate.lens],
    ['declaredFilterNarrowingScope', candidate.declaredFilterNarrowingScope],
    ...candidate.participants.map((p, i): [string, string] => [`participants[${i}].id`, p.id]),
    ...candidate.captureSubmissionIds.map((c, i): [string, string] => [`captureSubmissionIds[${i}]`, c]),
    ...candidate.readerFalseBeliefsSupportedByMap.map((b, i): [string, string] => [`readerFalseBeliefsSupportedByMap[${i}]`, b]),
  ];
  for (const [field, val] of textFields) {
    if (val && !screenTextFailClosed(val).ok) {
      errors.push(`SEC-5 fail-closed: walkthrough execution record field "${field}" contains secret or unclassifiable content.`);
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, record: candidate };
}

export interface WalkthroughGateVerdict {
  readonly ok: boolean;
  readonly status: 'gate-cleared' | 'trust-floor-failed' | 'verdict-unlawful' | 'judgment-failed';
  readonly gateCleared: boolean;
  /** Clearing the comprehension gate NEVER itself authorizes a Syzygy release (RFC9-45:276, NG-10). */
  readonly authorizesRelease: false;
  readonly renderedAsProjectObservedEvidence: false;
  readonly reasons: readonly string[];
}

export function validateWalkthroughReleaseGate(bundle: WalkthroughGateBundle): WalkthroughGateVerdict {
  const reasons: string[] = [];
  const records = Array.isArray(bundle.executionRecords) ? bundle.executionRecords : [];
  const dec = bundle.judgment;
  const pol = bundle.releasePolicy ?? null;
  const verifiedOwners = new Set(
    (bundle.verifiedOwnerPrincipals ?? []).map((p) => p.trim()).filter(Boolean),
  );
  const verifiedAdoptions = new Set(
    (bundle.verifiedOwnerAdoptionRefs ?? []).map((r) => r.trim()).filter(Boolean),
  );

  // Enforce RFC9-45 item 1 execution records in records/.
  const recordsById = new Map<string, WalkthroughExecutionRecord>();
  if (records.length === 0) {
    reasons.push('RFC9-45 verdict-unlawful: missing kernel-recorded execution record(s) in records/.');
  } else {
    for (const rec of records) {
      validateExecutionRecordFields(rec, reasons);
      const id = rec.recordId?.trim();
      if (id) {
        if (recordsById.has(id)) {
          reasons.push(`RFC9-45 verdict-unlawful: duplicate execution recordId "${id}".`);
        } else {
          recordsById.set(id, rec);
        }
      }
    }
  }

  if (pol !== null) {
    if (!isSafeArtifactUnderRoot(pol.artifactPath, 'policies')) {
      reasons.push(`RFC9-45 verdict-unlawful: owner release policy path "${pol.artifactPath}" must reside as a concrete file under policies/.`);
    }
    if (!pol.policyId || !pol.policyId.trim()) {
      reasons.push('RFC9-45 verdict-unlawful: release policy lacks non-empty policyId.');
    }
    const adoptionRef = pol.ownerAdoptionRef?.trim() ?? '';
    if (!adoptionRef || !verifiedAdoptions.has(adoptionRef)) {
      reasons.push('RFC9-45 verdict-unlawful: release policy ownerAdoptionRef is missing or not verified against recorded owner decisions.');
    }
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
      // NEVER trust self-asserted role flags or `owner:` string prefixes — verify against caller's verified owner principals!
      const isVerifiedOwner = verifiedOwners.has(judge);
      const delegatedEligible =
        pol !== null &&
        isSafeArtifactUnderRoot(pol.artifactPath, 'policies') &&
        verifiedAdoptions.has(pol.ownerAdoptionRef?.trim() ?? '') &&
        (pol.eligibleJudges ?? []).includes(judge);
      if (!isVerifiedOwner && !delegatedEligible) {
        reasons.push(
          `RFC9-45 verdict-unlawful: judge "${judge}" is not a verified owner principal and no verified policy in policies/ delegates walkthrough judging to them.`,
        );
      }
    }
    if (!dec.rationale || !dec.rationale.trim()) {
      reasons.push('RFC9-45 verdict-unlawful: judgment lacks a recorded rationale.');
    }
    if (!dec.scope || !dec.scope.trim()) {
      reasons.push('RFC9-45 verdict-unlawful: judgment lacks declared scope.');
    }
    if (!isValidIsoTimestamp(dec.instant)) {
      reasons.push('RFC9-45 verdict-unlawful: judgment lacks valid ISO instant timestamp.');
    }
    const refs = Array.isArray(dec.executionRecordRefs)
      ? dec.executionRecordRefs.map((r) => r.trim()).filter(Boolean)
      : [];
    if (refs.length === 0) {
      reasons.push('RFC9-45 verdict-unlawful: judgment lacks executionRecordRefs.');
    } else {
      const uniqueRefs = new Set(refs);
      if (uniqueRefs.size !== refs.length) {
        reasons.push('RFC9-45 verdict-unlawful: judgment executionRecordRefs contains duplicate record IDs.');
      }
      for (const ref of uniqueRefs) {
        if (!recordsById.has(ref)) {
          reasons.push(`RFC9-45 verdict-unlawful: judgment executionRecordRef "${ref}" does not match any provided execution record.`);
        }
      }
      for (const id of recordsById.keys()) {
        if (!uniqueRefs.has(id)) {
          reasons.push(`RFC9-45 verdict-unlawful: provided execution record "${id}" is unreferenced by judgment executionRecordRefs.`);
        }
      }
    }
    if (dec.supersedesJudgmentId && dec.supersedesJudgmentId.trim() === dec.judgmentId.trim()) {
      reasons.push('RFC9-45 verdict-unlawful: judgment cannot supersede itself.');
    }
    if ((bundle.supersededJudgmentIds ?? []).includes(dec.judgmentId.trim())) {
      reasons.push(`RFC9-45 verdict-unlawful: judgment "${dec.judgmentId}" has already been superseded.`);
    }
    if (!['pass', 'fail', 'insufficient-to-judge'].includes(dec.verdict)) {
      reasons.push(`RFC9-45 verdict-unlawful: walkthrough judgment verdict "${String(dec.verdict)}" is not one of pass | fail | insufficient-to-judge.`);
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

  // Release-blocking trust floor: ANY false reader belief supported by the map across ANY judged record fails unconditionally.
  const allFalseBeliefs: string[] = [];
  for (const rec of records) {
    for (const belief of rec.readerFalseBeliefsSupportedByMap) {
      allFalseBeliefs.push(`[${rec.project}/${rec.recordId}] ${belief}`);
    }
  }
  if (allFalseBeliefs.length > 0) {
    return {
      ok: false,
      status: 'trust-floor-failed',
      gateCleared: false,
      authorizesRelease: false,
      renderedAsProjectObservedEvidence: false,
      reasons: [
        `RFC9-45 trust-floor failure: ${allFalseBeliefs.length} false reader belief(s) supported by the map: ${allFalseBeliefs.join('; ')}.`,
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

  // RFC9-45:276 / NG-10: clearing the walkthrough gate NEVER itself authorizes a Syzygy release.
  return {
    ok: true,
    status: 'gate-cleared',
    gateCleared: true,
    authorizesRelease: false,
    renderedAsProjectObservedEvidence: false,
    reasons: [
      `Walkthrough gate cleared by ${dec!.attributedJudge} over ${records.length} execution record(s); clearing the gate does not itself authorize release (separate VIS-4 Owner-Class 4 release act required).`,
    ],
  };
}
