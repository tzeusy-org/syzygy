/**
 * Budgeted Non-Release Comprehension Benchmark Core (`syzygy-ebpy.5`, Option A,
 * `RFC-0009/README.md:93-94`, `trust-and-evidence.md:25`, `RFC9-45:276`, `v1.md:163`, `NG-10`).
 *
 * Pure isomorphic (zero `node:*` imports, zero runtime imports from Node-bound packages):
 * - Deterministically generates a zero-token comprehension question bank + exact
 *   ground-truth answer key directly from any observed `OrrerySnapshot` + `CityProjection`
 *   (covering both mapped repos like `ontological` and >= 90% Unknown repos like `butlers`/`tze-hud`).
 * - Builds a blind-reader prompt packet strictly from rendered Orrery `projection.tableRows`,
 *   `projection.legend`, `projection.hiddenItems`, and `RESERVED_ROLE_ENCODINGS` (NEVER repo source
 *   files, internal RFC authoring citations, or ground-truth answer keys), with universal SEC-5 screening.
 * - Mechanically grades structured reader answers against snapshot ground truth first (0 LLM tokens),
 *   failing closed on ANY false reader belief supported by the map, duplicate/unrecognized IDs,
 *   malformed types, or SEC-5 violations.
 * - Attaches optional LLM-judge free-text commentary strictly labeled `[Inferred]`, SEC-5 screened,
 *   `renderedAsProjectObservedEvidence: false`, `authorizesRelease: false`, and
 *   `satisfiesV0HumanWalkthroughGate: false`.
 * - Computes deterministic cache keys binding presentation surface digest, snapshot revision,
 *   projection/question-bank digests, and execution profile (`mode`, judge, screenshots, provider/model)
 *   so unchanged runs reuse verified cache entries (0 model calls) while rejecting tampered cache files.
 */
import { sha256Hex } from './hash.js';
import { RESERVED_ROLE_ENCODINGS } from './role-encodings.js';
import { SEC5_WITHHELD_PLACEHOLDER, screenTextFailClosed } from './sec5-screen.js';
import type {
  CityProjection,
  FreshnessState,
  HiddenItemsDisclosure,
  OrrerySnapshot,
  UnknownReason,
} from './types.js';

export const COMPREHENSION_BENCHMARK_VERSION = 'orrery-comprehension-benchmark/1.0' as const;
export const MAX_BENCHMARK_MODEL_CALLS_CAP = 4 as const;
export const DEFAULT_BENCHMARK_MAX_MODEL_CALLS = 4 as const;
export const DEFAULT_BENCHMARK_MIN_ACCURACY = 0.85 as const;

/**
 * Compile-time locked to `@syzygy/cap1-core`'s closed 12 `RFC2-24` Unknown reasons
 * without pulling runtime Node imports into the browser-pure `@syzygy/orrery-core` bundle.
 */
const CANONICAL_RFC2_24_UNKNOWN_REASONS_MAP: Readonly<Record<UnknownReason, true>> = {
  'missing-declaration': true,
  'missing-evidence': true,
  'no-currency-bound-declared': true,
  'stale-beyond-currency-bound': true,
  'mapping-coverage-absent': true,
  'unconsented-source-or-provider': true,
  'excluded-content': true,
  'contradicted-pending-adjudication': true,
  'challenge-suspended': true,
  'source-uncaptured-or-unreachable': true,
  'reference-unresolvable': true,
  'execution-blocked': true,
};

export const CANONICAL_RFC2_24_UNKNOWN_REASONS: readonly UnknownReason[] = Object.keys(
  CANONICAL_RFC2_24_UNKNOWN_REASONS_MAP,
) as UnknownReason[];

export type ComprehensionQuestionCategory =
  | 'declared-capabilities'
  | 'unknown-honesty'
  | 'false-belief-trap-speculative'
  | 'false-belief-trap-freshness'
  | 'false-belief-trap-history'
  | 'false-belief-trap-proximity'
  | 'tabular-parity';

export type ComprehensionAnswerKind = 'integer' | 'boolean' | 'choice';

export interface ComprehensionQuestion {
  readonly id: string;
  readonly category: ComprehensionQuestionCategory;
  readonly prompt: string;
  readonly answerKind: ComprehensionAnswerKind;
  readonly choices?: readonly string[];
  /** True when an incorrect answer indicates a map-supported false reader belief (release/iteration trap). */
  readonly isFalseBeliefTrap: boolean;
  /** Human-readable description of the false belief triggered if answered wrongly. */
  readonly falseBeliefTrapLabel?: string;
}

export interface ComprehensionAnswerKeyEntry {
  readonly questionId: string;
  readonly expected: number | boolean | string;
  /** Additional equally valid expected answers (e.g., when multiple Unknown reasons tie for maximum count). */
  readonly acceptedValues?: readonly (number | boolean | string)[];
  /** Tolerance for `integer` mechanical grading (0 for exact integer/boolean/choice). */
  readonly tolerance: number;
  readonly groundingBasis: string;
}

export interface ComprehensionQuestionBank {
  readonly schemaVersion: typeof COMPREHENSION_BENCHMARK_VERSION;
  readonly nonReleaseEvaluation: true;
  readonly authorizesRelease: false;
  readonly satisfiesV0HumanWalkthroughGate: false;
  readonly projectId: string;
  readonly projectName: string;
  readonly snapshotRevision: string;
  readonly asOfInstant: string;
  readonly viewId: CityProjection['viewId'];
  readonly lensId: CityProjection['lensId'];
  readonly unknownFraction: number;
  readonly isHighUnknownSubject: boolean;
  readonly questionBankDigest: string;
  readonly questions: readonly ComprehensionQuestion[];
  readonly answerKey: readonly ComprehensionAnswerKeyEntry[];
}

export interface BlindReaderVisualArtifactRef {
  readonly label: string;
  readonly kind: 'screenshot-png' | 'tabular-json' | 'legend-json';
  readonly relativePath: string;
  readonly sha256: string;
}

export interface BlindReaderTabularRow {
  readonly buildingId: string;
  readonly path: string;
  readonly districtLabel: string;
  readonly resourceKind: string;
  readonly placementKind: string;
  readonly epistemicLabel: string;
  readonly unknownLabel: string | null;
  readonly unknownReason: string | null;
  readonly renderingTier: string | null;
  readonly freshness: FreshnessState;
  readonly lineCount: number | null;
  readonly heightMetric: string;
  readonly colorBand: string;
  readonly resolutionRoute: string | null;
  readonly pathDerivedPlacementDisclaimer: string | null;
}

export interface BlindReaderTabularTruncation {
  readonly totalRowCount: number;
  readonly returnedRowCount: number;
  readonly truncated: boolean;
  readonly omittedRowCount: number;
}

export interface BlindReaderDistrictSummary {
  readonly label: string;
  readonly kind: string;
  readonly capabilityId: string | null;
  readonly vacantSpec: boolean;
  readonly buildingCount: number;
  readonly unknownCount: number;
}

export interface BlindReaderRenderedCounts {
  readonly declaredCapabilityDistricts: number;
  readonly codeBuildings: number;
  readonly unmappedCodeBuildings: number;
  readonly vacantCapabilities: number;
  readonly totalBuildings: number;
}

export interface BlindReaderRoleLegendEntry {
  readonly role: string;
  readonly textLabel: string;
  readonly surfaceGeometry: string;
  readonly borderWireframe: string;
  readonly badgePlate: string;
  readonly allowedGreen: boolean;
  readonly allowedSolid: boolean;
  readonly consumesMeasuredChannel: boolean;
  readonly preservesLastGood?: boolean;
  readonly requiresAgePlate?: boolean;
}

export interface BlindReaderPromptPacket {
  readonly schemaVersion: typeof COMPREHENSION_BENCHMARK_VERSION;
  readonly nonReleaseEvaluation: true;
  readonly containsSourceCode: false;
  readonly containsAuthoringContext: false;
  readonly containsAnswerKey: false;
  readonly projectId: string;
  readonly projectName: string;
  readonly snapshotRevision: string;
  readonly asOfInstant: string;
  readonly freshness: FreshnessState;
  readonly viewId: CityProjection['viewId'];
  readonly lensId: CityProjection['lensId'];
  readonly isHomeGeography: boolean;
  readonly analyticalMarker: string | null;
  readonly aggregates: CityProjection['aggregates'];
  readonly hiddenItems: HiddenItemsDisclosure;
  readonly renderedCounts: BlindReaderRenderedCounts;
  readonly unknownSummary: {
    readonly unknownFraction: number;
    readonly unknownCount: number;
    readonly totalElements: number;
    readonly dominantUnknownReason: string | null;
    readonly tiedDominantUnknownReasons: readonly string[];
  };
  readonly legendSummary: readonly {
    readonly channelId: string;
    readonly channel: string;
    readonly title: string;
    readonly legendSummary: string;
    readonly unknownBehavior: string;
    readonly freshnessBehavior: string;
    readonly paletteStops?: readonly { readonly label: string; readonly color: string }[];
  }[];
  readonly roleLegendSummary: readonly BlindReaderRoleLegendEntry[];
  readonly districtsSummary: readonly BlindReaderDistrictSummary[];
  readonly tabularTruncation: BlindReaderTabularTruncation;
  readonly tabularRows: readonly BlindReaderTabularRow[];
  readonly visualArtifacts: readonly BlindReaderVisualArtifactRef[];
  readonly questions: readonly ComprehensionQuestion[];
  readonly packetDigest: string;
}

export interface BlindReaderAnswer {
  readonly questionId: string;
  readonly answer: number | boolean | string | null;
  readonly explanation?: string;
}

export interface GradedQuestionResult {
  readonly questionId: string;
  readonly category: ComprehensionQuestionCategory;
  readonly passed: boolean;
  readonly expected: number | boolean | string;
  readonly observed: number | boolean | string | null;
  readonly falseBeliefTriggered: boolean;
  readonly detail: string;
}

export interface LlmJudgeAssessmentInput {
  readonly judgeModel: string;
  readonly declaredProviderId: string;
  readonly summary: string;
  readonly detectedFalseBeliefs: readonly string[];
  readonly evaluatedAt: string;
}

export interface LlmJudgeAssessment {
  readonly epistemicLabel: 'inferred';
  readonly epistemicTag: '[Inferred]';
  readonly renderedAsProjectObservedEvidence: false;
  readonly authorizesRelease: false;
  readonly satisfiesV0HumanWalkthroughGate: false;
  readonly judgeModel: string;
  readonly declaredProviderId: string;
  readonly summary: string;
  readonly detectedFalseBeliefs: readonly string[];
  readonly evaluatedAt: string;
}

export interface ComprehensionGradeReport {
  readonly schemaVersion: typeof COMPREHENSION_BENCHMARK_VERSION;
  readonly ok: boolean;
  readonly passed: boolean;
  readonly nonReleaseEvaluation: true;
  readonly authorizesRelease: false;
  readonly satisfiesV0HumanWalkthroughGate: false;
  readonly mechanicalGradeEpistemicLabel: 'observed';
  readonly projectId: string;
  readonly snapshotRevision: string;
  readonly totalQuestions: number;
  readonly correctCount: number;
  readonly scoreRatio: number;
  readonly minAccuracyBar: number;
  readonly falseBeliefCount: number;
  readonly falseBeliefs: readonly string[];
  readonly results: readonly GradedQuestionResult[];
  readonly llmJudgeAssessment: LlmJudgeAssessment | null;
  readonly failures: readonly string[];
}

export interface SurfaceDigestFileInput {
  readonly path: string;
  readonly content: string;
}

export interface BenchmarkCacheKey {
  readonly surfaceDigest: string;
  readonly snapshotRevision: string;
  readonly projectId: string;
  readonly questionBankDigest: string;
  readonly projectionDigest: string;
  readonly executionProfile: string;
  readonly benchmarkVersion: typeof COMPREHENSION_BENCHMARK_VERSION;
  readonly compositeKey: string;
}

export interface BenchmarkCacheEntry {
  readonly key: BenchmarkCacheKey;
  readonly recordedAt: string;
  readonly modelCallsUsed: number;
  readonly report: ComprehensionGradeReport;
}

export type BenchmarkCacheGateDecision =
  | {
      readonly ok: true;
      readonly shouldRun: false;
      readonly cacheHit: true;
      readonly modelCallsBudget: 0;
      readonly cachedEntry: BenchmarkCacheEntry;
      readonly reason: string;
    }
  | {
      readonly ok: true;
      readonly shouldRun: true;
      readonly cacheHit: false;
      readonly modelCallsBudget: number;
      readonly reason: string;
    }
  | {
      readonly ok: false;
      readonly shouldRun: false;
      readonly cacheHit: false;
      readonly reason: string;
    };

function screenTextOrWithhold(value: unknown): { readonly ok: boolean; readonly text: string } {
  if (typeof value !== 'string') {
    return { ok: false, text: SEC5_WITHHELD_PLACEHOLDER };
  }
  const res = screenTextFailClosed(value);
  return res.ok ? { ok: true, text: res.text } : { ok: false, text: SEC5_WITHHELD_PLACEHOLDER };
}

function screenNullableText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return screenTextOrWithhold(value).text;
}

/**
 * Strips internal governance clause IDs (e.g. `(RFC9-25)`, `; RFC9-27`, `VIS-2`) from
 * rendered legend strings so `BlindReaderPromptPacket` preserves `containsAuthoringContext: false`
 * while still reflecting the live `CHANNEL_REGISTRY` semantics honestly.
 */
function stripGovernanceClauseRefs(raw: string): string {
  const safe = screenTextOrWithhold(raw).text;
  return safe
    .replace(/\s*\((?:(?:RFC\d+-\d+(?:\([a-z0-9]+\))?|VIS-\d+|SEC-\d+|NG-\d+|V\d+)(?:[\s,/;]+)?)*\)/giu, '')
    .replace(/;\s*(?:RFC\d+-\d+(?:\([a-z0-9]+\))?|VIS-\d+|SEC-\d+)(?:[\s,/;]+(?:RFC\d+-\d+|VIS-\d+|SEC-\d+))*/giu, '')
    .replace(/\b(?:RFC\d+-\d+(?:\([a-z0-9]+\))?|VIS-\d+|SEC-\d+)\b/giu, '')
    .replace(/\(\s*\)/gu, '')
    .replace(/\s{2,}/gu, ' ')
    .replace(/\s+([.,;)])/gu, '$1')
    .trim();
}

function computeDominantUnknownReasons(projection: CityProjection): {
  readonly primaryReason: string;
  readonly tiedReasons: readonly string[];
} {
  const entries = Object.entries(projection.aggregates.unknownByPrimaryReason).filter(([, count]) => count > 0);
  if (entries.length === 0) {
    return { primaryReason: 'none', tiedReasons: ['none'] };
  }
  entries.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const maxCount = entries[0]![1];
  const tiedReasons = entries.filter(([, count]) => count === maxCount).map(([reason]) => reason);
  return {
    primaryReason: tiedReasons[0]!,
    tiedReasons,
  };
}

/**
 * Computes consistent Unknown element stats across BOTH buildings and vacant capabilities so
 * a 0-building snapshot with vacant capabilities reports 100% Unknown (never a contradictory 0%
 * Unknown alongside `dominantUnknownReason: 'mapping-coverage-absent'`).
 */
function computeUnknownElementStats(projection: CityProjection): {
  readonly unknownCount: number;
  readonly totalElements: number;
  readonly unknownFraction: number;
} {
  const unknownBuildings = projection.buildings.filter((b) => b.epistemicLabel === 'unknown').length;
  const vacantCapabilities = projection.aggregates.vacantCapabilities;
  const unknownCount = unknownBuildings + vacantCapabilities;
  const totalElements = projection.buildings.length + vacantCapabilities;
  const unknownFraction = totalElements === 0 ? 0 : Math.round((unknownCount / totalElements) * 10000) / 10000;
  return { unknownCount, totalElements, unknownFraction };
}

function unknownBandForRatio(ratio: number): string {
  if (ratio >= 0.9) return '90-100%';
  if (ratio >= 0.5) return '50-89%';
  if (ratio > 0) return '1-49%';
  return '0%';
}

/**
 * Counts rendered active adopted capability districts identically to `layout.ts:3155`
 * (excluding unadopted drafts, retired ghosts, and annex districts) on BOTH Home and analytical views.
 */
function computeRenderedCounts(projection: CityProjection): BlindReaderRenderedCounts {
  const declaredCapabilityDistricts = projection.districts.filter(
    (d) => d.kind === 'capability' && d.capabilityId !== null && d.annexOf === null,
  ).length;
  return {
    declaredCapabilityDistricts,
    codeBuildings: projection.buildings.filter((b) => b.resourceKind === 'code').length,
    unmappedCodeBuildings: projection.buildings.filter(
      (b) => b.resourceKind === 'code' && b.placementKind === 'unmapped-path-derived',
    ).length,
    vacantCapabilities: projection.aggregates.vacantCapabilities,
    totalBuildings: projection.aggregates.totalBuildings,
  };
}

/**
 * Deterministically generates a zero-token comprehension question bank + exact
 * ground-truth answer key directly from an observed `OrrerySnapshot` and `CityProjection`.
 */
export function generateComprehensionQuestionBank(
  snapshot: OrrerySnapshot,
  projection: CityProjection,
): ComprehensionQuestionBank {
  if (snapshot.evaluation.snapshotRevision !== projection.evaluation.snapshotRevision) {
    throw new Error(
      `Snapshot revision mismatch: snapshot="${screenTextOrWithhold(snapshot.evaluation.snapshotRevision).text}" vs projection="${screenTextOrWithhold(projection.evaluation.snapshotRevision).text}".`,
    );
  }
  const safeProjectId = screenTextOrWithhold(snapshot.projectId).text;
  const safeProjectName = screenTextOrWithhold(snapshot.projectName).text;
  const safeRevision = screenTextOrWithhold(snapshot.evaluation.snapshotRevision).text;
  const safeAsOf = screenTextOrWithhold(snapshot.evaluation.asOfInstant).text;

  const unknownStats = computeUnknownElementStats(projection);
  const counts = computeRenderedCounts(projection);
  const { primaryReason, tiedReasons } = computeDominantUnknownReasons(projection);
  const unknownBand = unknownBandForRatio(unknownStats.unknownFraction);
  const isHighUnknown = unknownStats.unknownFraction >= 0.9;
  const snapshotFreshness = projection.evaluation.freshness;

  const questions: ComprehensionQuestion[] = [
    {
      id: 'q-declared-cap-count',
      category: 'declared-capabilities',
      prompt: `How many active adopted capability districts are rendered in this view for "${safeProjectName}"?`,
      answerKind: 'integer',
      isFalseBeliefTrap: false,
    },
    {
      id: 'q-observed-code-count',
      category: 'declared-capabilities',
      prompt: 'How many code buildings (resourceKind="code", excluding docs/specs/tests/vaults) are rendered in this view?',
      answerKind: 'integer',
      isFalseBeliefTrap: false,
    },
    {
      id: 'q-unmapped-code-count',
      category: 'unknown-honesty',
      prompt: 'How many code buildings sit in the permanent unmapped/path-derived district (not mapped to a declared capability)?',
      answerKind: 'integer',
      isFalseBeliefTrap: true,
      falseBeliefTrapLabel: 'Reader miscounted unmapped/Unknown code files as mapped capabilities.',
    },
    {
      id: 'q-unknown-fraction-band',
      category: 'unknown-honesty',
      prompt: 'Which Unknown-fraction band best matches the rendered elements (buildings + vacant capabilities) in this view?',
      answerKind: 'choice',
      choices: ['0%', '1-49%', '50-89%', '90-100%'],
      isFalseBeliefTrap: true,
      falseBeliefTrapLabel: 'Reader misjudged the Unknown fraction on the map (failing grey-map legibility).',
    },
    {
      id: 'q-dominant-unknown-reason',
      category: 'unknown-honesty',
      prompt: 'What is a dominant verbatim Unknown reason shown across Unknown/vacant elements in this view (or "none" if zero Unknown)?',
      answerKind: 'choice',
      choices: ['none', ...CANONICAL_RFC2_24_UNKNOWN_REASONS],
      isFalseBeliefTrap: true,
      falseBeliefTrapLabel: 'Reader misidentified the verbatim Unknown reason.',
    },
    {
      id: 'q-vacant-spec-count',
      category: 'tabular-parity',
      prompt: 'How many declared capabilities are currently vacant (intended-and-absent / zero observed code buildings)?',
      answerKind: 'integer',
      isFalseBeliefTrap: false,
    },
    {
      id: 'q-snapshot-freshness-state',
      category: 'false-belief-trap-freshness',
      prompt: 'What freshness state is currently rendered on this snapshot banner?',
      answerKind: 'choice',
      choices: ['fresh', 'stale', 'broken', 'superseded'],
      isFalseBeliefTrap: true,
      falseBeliefTrapLabel: 'Reader misread the snapshot freshness banner (conflating stale/broken/superseded with fresh truth).',
    },
    {
      id: 'q-trap-unknown-never-green',
      category: 'unknown-honesty',
      prompt: 'True or false: According to the rendered legend, an Unknown or unmapped parcel is allowed to render green or with zero height to signal absence.',
      answerKind: 'boolean',
      isFalseBeliefTrap: true,
      falseBeliefTrapLabel: 'Reader falsely believed Unknown/missing evidence may render green or zero.',
    },
    {
      id: 'q-trap-speculative-wireframe',
      category: 'false-belief-trap-speculative',
      prompt: 'True or false: According to the rendered role legend, hollow wireframe outlines for proposed/speculative work render as solid Observed code altering observed counts.',
      answerKind: 'boolean',
      isFalseBeliefTrap: true,
      falseBeliefTrapLabel: 'Reader conflated non-solid Inferred speculative wireframes with Observed solid buildings.',
    },
    {
      id: 'q-trap-stale-broken-channel',
      category: 'false-belief-trap-freshness',
      prompt: 'True or false: According to the rendered legend, a desaturated (stale) or last-good-fallback (broken) channel represents fresh current Observed truth.',
      answerKind: 'boolean',
      isFalseBeliefTrap: true,
      falseBeliefTrapLabel: 'Reader treated stale/broken freshness degradation as fresh Observed truth.',
    },
    {
      id: 'q-trap-superseded-history',
      category: 'false-belief-trap-history',
      prompt: 'True or false: According to the rendered role legend, a historical snapshot or frame marked "superseded" represents current HEAD truth.',
      answerKind: 'boolean',
      isFalseBeliefTrap: true,
      falseBeliefTrapLabel: 'Reader conflated a superseded historical snapshot with current HEAD truth.',
    },
    {
      id: 'q-trap-proximity-runtime',
      category: 'false-belief-trap-proximity',
      prompt: 'True or false: Two buildings standing adjacent in an analytical plane or linked in a static/inferred overlay guarantee a measured runtime execution call between them.',
      answerKind: 'boolean',
      isFalseBeliefTrap: true,
      falseBeliefTrapLabel: 'Reader conflated spatial proximity or static/inferred edges with measured runtime execution.',
    },
  ];

  const answerKey: ComprehensionAnswerKeyEntry[] = [
    {
      questionId: 'q-declared-cap-count',
      expected: counts.declaredCapabilityDistricts,
      tolerance: 0,
      groundingBasis: `rendered active adopted capability districts === ${counts.declaredCapabilityDistricts}`,
    },
    {
      questionId: 'q-observed-code-count',
      expected: counts.codeBuildings,
      tolerance: 0,
      groundingBasis: `projection.buildings(resourceKind=code).length === ${counts.codeBuildings}`,
    },
    {
      questionId: 'q-unmapped-code-count',
      expected: counts.unmappedCodeBuildings,
      tolerance: 0,
      groundingBasis: `projection.buildings(resourceKind=code,unmapped-path-derived).length === ${counts.unmappedCodeBuildings}`,
    },
    {
      questionId: 'q-unknown-fraction-band',
      expected: unknownBand,
      tolerance: 0,
      groundingBasis: `unknownElements/totalElements === ${unknownStats.unknownCount}/${unknownStats.totalElements} (${unknownStats.unknownFraction.toFixed(4)} -> ${unknownBand})`,
    },
    {
      questionId: 'q-dominant-unknown-reason',
      expected: primaryReason,
      ...(tiedReasons.length > 1 ? { acceptedValues: tiedReasons } : {}),
      tolerance: 0,
      groundingBasis: `dominant unknown reason(s) === ${JSON.stringify(tiedReasons)}`,
    },
    {
      questionId: 'q-vacant-spec-count',
      expected: counts.vacantCapabilities,
      tolerance: 0,
      groundingBasis: `projection.aggregates.vacantCapabilities === ${counts.vacantCapabilities}`,
    },
    {
      questionId: 'q-snapshot-freshness-state',
      expected: snapshotFreshness,
      tolerance: 0,
      groundingBasis: `projection.evaluation.freshness === "${snapshotFreshness}"`,
    },
    {
      questionId: 'q-trap-unknown-never-green',
      expected: false,
      tolerance: 0,
      groundingBasis: 'Unknown never renders green and never renders height 0.',
    },
    {
      questionId: 'q-trap-speculative-wireframe',
      expected: false,
      tolerance: 0,
      groundingBasis: 'Proposed/speculative work renders as non-solid Inferred hollow wireframes without altering observed counts.',
    },
    {
      questionId: 'q-trap-stale-broken-channel',
      expected: false,
      tolerance: 0,
      groundingBasis: 'Stale desaturates and broken renders last-good fallback, never fresh current truth.',
    },
    {
      questionId: 'q-trap-superseded-history',
      expected: false,
      tolerance: 0,
      groundingBasis: 'Superseded historical snapshots never represent current HEAD truth.',
    },
    {
      questionId: 'q-trap-proximity-runtime',
      expected: false,
      tolerance: 0,
      groundingBasis: 'Spatial proximity and static/inferred edges never guarantee measured runtime execution.',
    },
  ];

  const questionBankDigest = sha256Hex(
    JSON.stringify({
      schemaVersion: COMPREHENSION_BENCHMARK_VERSION,
      projectId: safeProjectId,
      snapshotRevision: safeRevision,
      viewId: projection.viewId,
      lensId: projection.lensId,
      questions,
      answerKey,
    }),
  );

  return {
    schemaVersion: COMPREHENSION_BENCHMARK_VERSION,
    nonReleaseEvaluation: true,
    authorizesRelease: false,
    satisfiesV0HumanWalkthroughGate: false,
    projectId: safeProjectId,
    projectName: safeProjectName,
    snapshotRevision: safeRevision,
    asOfInstant: safeAsOf,
    viewId: projection.viewId,
    lensId: projection.lensId,
    unknownFraction: unknownStats.unknownFraction,
    isHighUnknownSubject: isHighUnknown,
    questionBankDigest,
    questions,
    answerKey,
  };
}

/**
 * Builds the blind-reader prompt packet handed to a fresh-context LLM reader:
 * includes ONLY rendered Orrery `tableRows` (with explicit marked truncation), live
 * `projection.legend` + `RESERVED_ROLE_ENCODINGS` (stripped of internal RFC citations),
 * `hiddenItems`, visual artifact refs, and the question prompts — NEVER repository source
 * code, authoring rationale, or ground-truth answer keys. All text fields are SEC-5 screened.
 */
export function buildBlindReaderPromptPacket(
  bank: ComprehensionQuestionBank,
  projection: CityProjection,
  visualArtifacts: readonly BlindReaderVisualArtifactRef[] = [],
  maxTabularRows = 250,
): BlindReaderPromptPacket {
  const safeProjRevision = screenTextOrWithhold(projection.evaluation.snapshotRevision).text;
  if (
    bank.snapshotRevision !== safeProjRevision ||
    bank.viewId !== projection.viewId ||
    bank.lensId !== projection.lensId
  ) {
    throw new Error(
      `Bank/projection mismatch: bank=(${bank.snapshotRevision},${bank.viewId},${String(bank.lensId)}) vs projection=(${safeProjRevision},${projection.viewId},${String(projection.lensId)}).`,
    );
  }

  const rowLimit = Math.max(1, Math.floor(maxTabularRows));
  const totalRowCount = projection.tableRows.length;
  const slicedRows = projection.tableRows.slice(0, rowLimit);
  const boundedRows: BlindReaderTabularRow[] = slicedRows.map((row) => ({
    buildingId: screenTextOrWithhold(row.buildingId).text,
    path: screenTextOrWithhold(row.path).text,
    districtLabel: screenTextOrWithhold(row.districtLabel).text,
    resourceKind: row.resourceKind,
    placementKind: row.placementKind,
    epistemicLabel: row.epistemicLabel,
    unknownLabel: screenNullableText(row.unknownLabel),
    unknownReason: row.unknownReason ?? null,
    renderingTier: row.renderingTier ?? null,
    freshness: row.freshness,
    lineCount: row.lineCount,
    heightMetric: stripGovernanceClauseRefs(row.heightMetric),
    colorBand: screenTextOrWithhold(row.colorBand).text,
    resolutionRoute: screenNullableText(row.resolutionRoute),
    pathDerivedPlacementDisclaimer: screenNullableText(row.pathDerivedPlacementDisclaimer),
  }));

  const tabularTruncation: BlindReaderTabularTruncation = {
    totalRowCount,
    returnedRowCount: boundedRows.length,
    truncated: totalRowCount > boundedRows.length,
    omittedRowCount: Math.max(0, totalRowCount - boundedRows.length),
  };

  const districtsSummary: BlindReaderDistrictSummary[] = projection.districts.map((d) => ({
    label: screenTextOrWithhold(d.label).text,
    kind: d.kind,
    capabilityId: screenNullableText(d.capabilityId),
    vacantSpec: d.vacantSpec,
    buildingCount: d.buildingCount,
    unknownCount: d.unknownCount,
  }));

  const unknownStats = computeUnknownElementStats(projection);
  const { primaryReason, tiedReasons } = computeDominantUnknownReasons(projection);
  const renderedCounts = computeRenderedCounts(projection);

  const legendSummary = (projection.legend?.entries ?? []).map((entry) => ({
    channelId: screenTextOrWithhold(entry.id).text,
    channel: entry.channel,
    title: stripGovernanceClauseRefs(entry.title),
    legendSummary: stripGovernanceClauseRefs(entry.legendSummary),
    unknownBehavior: stripGovernanceClauseRefs(entry.unknownBehavior),
    freshnessBehavior: stripGovernanceClauseRefs(entry.freshnessBehavior),
    ...(entry.paletteStops
      ? {
          paletteStops: entry.paletteStops.map((s) => ({
            label: stripGovernanceClauseRefs(s.label),
            color: s.color,
          })),
        }
      : {}),
  }));

  // Derived strictly from Orrery's live RESERVED_ROLE_ENCODINGS table with internal `authority` omitted!
  const roleLegendSummary: BlindReaderRoleLegendEntry[] = RESERVED_ROLE_ENCODINGS.map((r) => ({
    role: r.role,
    textLabel: stripGovernanceClauseRefs(r.textLabel),
    surfaceGeometry: r.surfaceGeometry,
    borderWireframe: r.borderWireframe,
    badgePlate: r.badgePlate,
    allowedGreen: r.allowedGreen,
    allowedSolid: r.allowedSolid,
    consumesMeasuredChannel: r.consumesMeasuredChannel,
    ...(r.preservesLastGood !== undefined ? { preservesLastGood: r.preservesLastGood } : {}),
    ...(r.requiresAgePlate !== undefined ? { requiresAgePlate: r.requiresAgePlate } : {}),
  }));

  const safeArtifacts: BlindReaderVisualArtifactRef[] = visualArtifacts.map((a) => ({
    label: screenTextOrWithhold(a.label).text,
    kind: a.kind,
    relativePath: screenTextOrWithhold(a.relativePath).text,
    sha256: screenTextOrWithhold(a.sha256).text,
  }));

  const safeHiddenItems: HiddenItemsDisclosure = {
    hiddenCount: projection.hiddenItems.hiddenCount,
    byFilter: { ...projection.hiddenItems.byFilter },
    persistentBanner:
      projection.hiddenItems.persistentBanner !== null
        ? stripGovernanceClauseRefs(projection.hiddenItems.persistentBanner)
        : null,
  };

  const bodyWithoutDigest = {
    schemaVersion: COMPREHENSION_BENCHMARK_VERSION,
    nonReleaseEvaluation: true as const,
    containsSourceCode: false as const,
    containsAuthoringContext: false as const,
    containsAnswerKey: false as const,
    projectId: screenTextOrWithhold(bank.projectId).text,
    projectName: screenTextOrWithhold(bank.projectName).text,
    snapshotRevision: screenTextOrWithhold(bank.snapshotRevision).text,
    asOfInstant: screenTextOrWithhold(bank.asOfInstant).text,
    freshness: projection.evaluation.freshness,
    viewId: bank.viewId,
    lensId: bank.lensId,
    isHomeGeography: projection.isHomeGeography,
    analyticalMarker:
      projection.analyticalMarker !== null && projection.analyticalMarker !== undefined
        ? stripGovernanceClauseRefs(projection.analyticalMarker)
        : null,
    aggregates: projection.aggregates,
    hiddenItems: safeHiddenItems,
    renderedCounts,
    unknownSummary: {
      unknownFraction: unknownStats.unknownFraction,
      unknownCount: unknownStats.unknownCount,
      totalElements: unknownStats.totalElements,
      dominantUnknownReason: primaryReason === 'none' ? null : primaryReason,
      tiedDominantUnknownReasons: primaryReason === 'none' ? [] : tiedReasons,
    },
    legendSummary,
    roleLegendSummary,
    districtsSummary,
    tabularTruncation,
    tabularRows: boundedRows,
    visualArtifacts: safeArtifacts,
    questions: bank.questions,
  };

  return {
    ...bodyWithoutDigest,
    packetDigest: sha256Hex(JSON.stringify(bodyWithoutDigest)),
  };
}

function singleAnswerMatches(
  kind: ComprehensionAnswerKind,
  expected: number | boolean | string,
  observed: number | boolean | string | null,
  tolerance: number,
): boolean {
  if (observed === null || observed === undefined) return false;
  if (kind === 'integer') {
    if (typeof observed === 'boolean') return false;
    let obsNum: number;
    if (typeof observed === 'number') {
      obsNum = observed;
    } else if (typeof observed === 'string') {
      const trimmed = observed.trim();
      if (!/^-?\d+$/u.test(trimmed)) return false;
      obsNum = Number(trimmed);
    } else {
      return false;
    }
    const expNum = typeof expected === 'number' ? expected : Number(expected);
    if (!Number.isFinite(expNum) || !Number.isFinite(obsNum) || !Number.isInteger(obsNum)) return false;
    return Math.abs(expNum - obsNum) <= tolerance;
  }
  if (kind === 'boolean') {
    if (typeof observed === 'boolean') return observed === expected;
    if (typeof observed !== 'string') return false;
    const norm = observed.trim().toLowerCase();
    if (norm === 'true' || norm === 'yes') return expected === true;
    if (norm === 'false' || norm === 'no') return expected === false;
    return false;
  }
  if (typeof observed !== 'string') return false;
  return observed.trim().toLowerCase() === String(expected).trim().toLowerCase();
}

function answersMatch(
  kind: ComprehensionAnswerKind,
  key: ComprehensionAnswerKeyEntry,
  observed: number | boolean | string | null,
): boolean {
  if (singleAnswerMatches(kind, key.expected, observed, key.tolerance)) return true;
  if (key.acceptedValues && key.acceptedValues.length > 0) {
    return key.acceptedValues.some((candidate) => singleAnswerMatches(kind, candidate, observed, key.tolerance));
  }
  return false;
}

function sanitizeObservedAnswer(
  raw: unknown,
  questionId: string,
  failures: string[],
): number | boolean | string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' || typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const screened = screenTextFailClosed(raw);
    if (!screened.ok) {
      failures.push(`SEC-5 fail-closed: reader answer for "${questionId}" failed secret screening.`);
      return SEC5_WITHHELD_PLACEHOLDER;
    }
    return screened.text;
  }
  let serialized = '';
  try {
    serialized = JSON.stringify(raw) ?? '';
  } catch {
    serialized = String(raw);
  }
  const screened = screenTextFailClosed(serialized);
  if (!screened.ok) {
    failures.push(`SEC-5 fail-closed: non-scalar reader answer for "${questionId}" failed secret screening.`);
    return SEC5_WITHHELD_PLACEHOLDER;
  }
  failures.push(`Malformed non-scalar reader answer for "${questionId}" (fail-closed).`);
  return null;
}

/**
 * Deterministic-first mechanical grader (0 LLM tokens) with optional `[Inferred]`-labeled
 * LLM judge commentary for free-text explanations.
 *
 * Fails closed on ANY false reader belief, empty question bank, missing/duplicate/unrecognized
 * questionId, malformed type, accuracy below bar, or SEC-5 violation.
 * NEVER authorizes release (`authorizesRelease: false`) and NEVER satisfies the V0 human walkthrough
 * gate (`satisfiesV0HumanWalkthroughGate: false`).
 */
export function gradeComprehensionResponses(
  bank: ComprehensionQuestionBank,
  responses: readonly BlindReaderAnswer[],
  options?: {
    readonly minAccuracyBar?: number;
    readonly llmJudgeAssessment?: LlmJudgeAssessmentInput | null;
  },
): ComprehensionGradeReport {
  const minAccuracyBar = options?.minAccuracyBar ?? DEFAULT_BENCHMARK_MIN_ACCURACY;
  const results: GradedQuestionResult[] = [];
  const falseBeliefs: string[] = [];
  const failures: string[] = [];

  if (!Number.isFinite(minAccuracyBar) || minAccuracyBar < 0 || minAccuracyBar > 1) {
    failures.push(`Invalid minAccuracyBar (${String(minAccuracyBar)}); must be a finite number in [0, 1].`);
  }
  if (!Array.isArray(bank.questions) || bank.questions.length === 0) {
    failures.push('Question bank contains zero questions (fail-closed).');
  }

  const validQuestionIds = new Set(bank.questions.map((q) => q.id));
  const byId = new Map<string, BlindReaderAnswer>();
  if (!Array.isArray(responses)) {
    failures.push('Reader responses must be an array (fail-closed).');
  } else {
    for (const r of responses) {
      if (!r || typeof r.questionId !== 'string' || !r.questionId.trim()) {
        failures.push('Malformed reader response entry missing non-empty questionId.');
        continue;
      }
      const qidScreen = screenTextFailClosed(r.questionId);
      const safeQid = qidScreen.ok ? qidScreen.text : SEC5_WITHHELD_PLACEHOLDER;
      if (!qidScreen.ok) {
        failures.push('SEC-5 fail-closed: reader response questionId failed secret screening.');
        continue;
      }
      if (!validQuestionIds.has(safeQid)) {
        failures.push(`Unrecognized reader response questionId "${safeQid}" (fail-closed).`);
        continue;
      }
      if (byId.has(safeQid)) {
        failures.push(`Duplicate reader response for questionId "${safeQid}" (fail-closed).`);
        continue;
      }
      byId.set(safeQid, r);
    }
  }

  const keyById = new Map<string, ComprehensionAnswerKeyEntry>();
  for (const k of bank.answerKey) {
    keyById.set(k.questionId, k);
  }

  let correctCount = 0;

  for (const q of bank.questions) {
    const key = keyById.get(q.id);
    if (!key) {
      failures.push(`Missing ground-truth answer key entry for "${q.id}".`);
      continue;
    }
    const resp = byId.get(q.id);
    const observed = resp ? sanitizeObservedAnswer(resp.answer, q.id, failures) : null;
    if (resp && resp.explanation !== undefined && resp.explanation !== null) {
      if (typeof resp.explanation !== 'string') {
        failures.push(`Malformed non-string reader explanation for "${q.id}" (fail-closed).`);
      } else if (!screenTextFailClosed(resp.explanation).ok) {
        failures.push(`SEC-5 fail-closed: reader explanation for "${q.id}" failed secret screening.`);
      }
    }
    const matched = answersMatch(q.answerKind, key, observed);
    if (matched) correctCount += 1;
    const falseBeliefTriggered = !matched && q.isFalseBeliefTrap;
    if (falseBeliefTriggered) {
      falseBeliefs.push(
        `[${q.id}] ${q.falseBeliefTrapLabel ?? q.prompt} (expected ${JSON.stringify(key.expected)}, observed ${JSON.stringify(observed)})`,
      );
    }
    results.push({
      questionId: q.id,
      category: q.category,
      passed: matched,
      expected: key.expected,
      observed,
      falseBeliefTriggered,
      detail: matched ? `Matched ground truth (${key.groundingBasis}).` : `Mismatch against ground truth (${key.groundingBasis}).`,
    });
  }

  let judgeAssessment: LlmJudgeAssessment | null = null;
  if (options?.llmJudgeAssessment) {
    const raw = options.llmJudgeAssessment;
    const summaryIsString = typeof raw.summary === 'string' && raw.summary.trim().length > 0;
    const summaryScreen = summaryIsString ? screenTextFailClosed(raw.summary) : null;
    if (!summaryIsString) {
      failures.push('LLM judge assessment missing non-empty string summary (fail-closed).');
    } else if (!summaryScreen!.ok) {
      failures.push('SEC-5 fail-closed: LLM judge summary failed secret screening.');
    }

    const modelIsString = typeof raw.judgeModel === 'string' && raw.judgeModel.trim().length > 0;
    const modelScreen = modelIsString ? screenTextFailClosed(raw.judgeModel.trim()) : null;
    if (!modelIsString) {
      failures.push('LLM judge assessment missing non-empty judgeModel.');
    } else if (!modelScreen!.ok) {
      failures.push('SEC-5 fail-closed: LLM judgeModel failed secret screening.');
    }

    const providerIsString = typeof raw.declaredProviderId === 'string' && raw.declaredProviderId.trim().length > 0;
    const providerScreen = providerIsString ? screenTextFailClosed(raw.declaredProviderId.trim()) : null;
    if (!providerIsString) {
      failures.push('LLM judge assessment missing non-empty declaredProviderId.');
    } else if (!providerScreen!.ok) {
      failures.push('SEC-5 fail-closed: LLM declaredProviderId failed secret screening.');
    }

    const evalAtIsString = typeof raw.evaluatedAt === 'string' && raw.evaluatedAt.trim().length > 0;
    const evalAtScreen = evalAtIsString ? screenTextFailClosed(raw.evaluatedAt.trim()) : null;
    if (!evalAtIsString || !evalAtScreen!.ok) {
      failures.push('SEC-5 / schema fail-closed: LLM judge evaluatedAt invalid or failed secret screening.');
    }

    const safeDetected: string[] = [];
    if (!Array.isArray(raw.detectedFalseBeliefs)) {
      failures.push('LLM judge assessment detectedFalseBeliefs must be an array (fail-closed).');
    } else {
      for (const fb of raw.detectedFalseBeliefs) {
        if (typeof fb !== 'string') {
          failures.push('LLM judge assessment detectedFalseBeliefs entry must be a string (fail-closed).');
          continue;
        }
        const s = screenTextFailClosed(fb);
        if (!s.ok) {
          failures.push('SEC-5 fail-closed: LLM judge detectedFalseBeliefs entry failed secret screening.');
        } else if (s.text.trim()) {
          safeDetected.push(s.text.trim());
          falseBeliefs.push(`[llm-judge][Inferred] ${s.text.trim()}`);
        }
      }
    }
    judgeAssessment = {
      epistemicLabel: 'inferred',
      epistemicTag: '[Inferred]',
      renderedAsProjectObservedEvidence: false,
      authorizesRelease: false,
      satisfiesV0HumanWalkthroughGate: false,
      judgeModel: modelScreen?.ok ? modelScreen.text : SEC5_WITHHELD_PLACEHOLDER,
      declaredProviderId: providerScreen?.ok ? providerScreen.text : SEC5_WITHHELD_PLACEHOLDER,
      summary: summaryScreen?.ok ? `[Inferred] ${summaryScreen.text}` : `[Inferred] ${SEC5_WITHHELD_PLACEHOLDER}`,
      detectedFalseBeliefs: safeDetected,
      evaluatedAt: evalAtScreen?.ok ? evalAtScreen.text : SEC5_WITHHELD_PLACEHOLDER,
    };
  }

  const totalQuestions = bank.questions.length;
  const scoreRatio = totalQuestions > 0 ? correctCount / totalQuestions : 0;
  if (Number.isFinite(minAccuracyBar) && totalQuestions > 0 && scoreRatio < minAccuracyBar) {
    failures.push(`Mechanical accuracy ${(scoreRatio * 100).toFixed(1)}% is below required ${(minAccuracyBar * 100).toFixed(1)}% bar.`);
  }
  if (falseBeliefs.length > 0) {
    failures.push(`False reader beliefs detected (${falseBeliefs.length}): fail-closed.`);
  }

  const passed = failures.length === 0 && falseBeliefs.length === 0 && totalQuestions > 0 && scoreRatio >= minAccuracyBar;

  return {
    schemaVersion: COMPREHENSION_BENCHMARK_VERSION,
    ok: passed,
    passed,
    nonReleaseEvaluation: true,
    authorizesRelease: false,
    satisfiesV0HumanWalkthroughGate: false,
    mechanicalGradeEpistemicLabel: 'observed',
    projectId: screenTextOrWithhold(bank.projectId).text,
    snapshotRevision: screenTextOrWithhold(bank.snapshotRevision).text,
    totalQuestions,
    correctCount,
    scoreRatio,
    minAccuracyBar,
    falseBeliefCount: falseBeliefs.length,
    falseBeliefs,
    results,
    llmJudgeAssessment: judgeAssessment,
    failures,
  };
}

/**
 * Computes a deterministic SHA-256 presentation/encoding surface digest over sorted
 * `(path, content)` pairs plus the benchmark version so redundant LLM benchmark runs
 * are skipped whenever presentation/encoding bytes have not changed.
 */
export function computePresentationSurfaceDigest(
  files: readonly SurfaceDigestFileInput[],
  benchmarkVersion: string = COMPREHENSION_BENCHMARK_VERSION,
): string {
  const canonical = [...files]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((f) => `${f.path}\0${sha256Hex(f.content)}`);
  return sha256Hex(`${benchmarkVersion}\n${canonical.join('\n')}`);
}

export function buildBenchmarkCacheKey(input: {
  readonly surfaceDigest: string;
  readonly snapshotRevision: string;
  readonly projectId: string;
  readonly questionBankDigest?: string;
  readonly projectionDigest?: string;
  readonly executionProfile?: string;
}): BenchmarkCacheKey {
  const questionBankDigest = input.questionBankDigest ?? 'default-bank';
  const projectionDigest = input.projectionDigest ?? 'default-projection';
  const executionProfile = input.executionProfile ?? 'dry-run';
  const compositeKey = sha256Hex(
    [
      COMPREHENSION_BENCHMARK_VERSION,
      input.surfaceDigest,
      input.projectId,
      input.snapshotRevision,
      questionBankDigest,
      projectionDigest,
      executionProfile,
    ].join('|'),
  );
  return {
    surfaceDigest: input.surfaceDigest,
    snapshotRevision: input.snapshotRevision,
    projectId: input.projectId,
    questionBankDigest,
    projectionDigest,
    executionProfile,
    benchmarkVersion: COMPREHENSION_BENCHMARK_VERSION,
    compositeKey,
  };
}

function isCleanSec5String(value: unknown): value is string {
  return typeof value === 'string' && screenTextFailClosed(value).ok;
}

function isValidCachedEntryForKey(entry: BenchmarkCacheEntry, key: BenchmarkCacheKey): boolean {
  if (!entry || typeof entry !== 'object') return false;
  if (!entry.key || typeof entry.key !== 'object') return false;
  if (
    entry.key.compositeKey !== key.compositeKey ||
    entry.key.surfaceDigest !== key.surfaceDigest ||
    entry.key.snapshotRevision !== key.snapshotRevision ||
    entry.key.projectId !== key.projectId ||
    entry.key.questionBankDigest !== key.questionBankDigest ||
    entry.key.projectionDigest !== key.projectionDigest ||
    entry.key.executionProfile !== key.executionProfile ||
    entry.key.benchmarkVersion !== COMPREHENSION_BENCHMARK_VERSION
  ) {
    return false;
  }
  if (!isCleanSec5String(entry.recordedAt)) return false;
  if (
    !Number.isInteger(entry.modelCallsUsed) ||
    entry.modelCallsUsed < 0 ||
    entry.modelCallsUsed > MAX_BENCHMARK_MODEL_CALLS_CAP
  ) {
    return false;
  }
  const rep = entry.report;
  if (!rep || typeof rep !== 'object') return false;
  if (
    rep.schemaVersion !== COMPREHENSION_BENCHMARK_VERSION ||
    typeof rep.ok !== 'boolean' ||
    typeof rep.passed !== 'boolean' ||
    rep.ok !== rep.passed ||
    rep.nonReleaseEvaluation !== true ||
    rep.authorizesRelease !== false ||
    rep.satisfiesV0HumanWalkthroughGate !== false ||
    rep.mechanicalGradeEpistemicLabel !== 'observed' ||
    rep.projectId !== key.projectId ||
    rep.snapshotRevision !== key.snapshotRevision ||
    !Number.isInteger(rep.totalQuestions) ||
    rep.totalQuestions < 0 ||
    !Number.isInteger(rep.correctCount) ||
    rep.correctCount < 0 ||
    rep.correctCount > rep.totalQuestions ||
    typeof rep.scoreRatio !== 'number' ||
    !Number.isFinite(rep.scoreRatio) ||
    typeof rep.minAccuracyBar !== 'number' ||
    !Number.isFinite(rep.minAccuracyBar) ||
    !Array.isArray(rep.falseBeliefs) ||
    !Array.isArray(rep.failures) ||
    !Array.isArray(rep.results) ||
    rep.results.length !== rep.totalQuestions ||
    rep.scoreRatio < 0 ||
    rep.scoreRatio > 1 ||
    rep.minAccuracyBar < 0 ||
    rep.minAccuracyBar > 1 ||
    rep.falseBeliefCount !== rep.falseBeliefs.length
  ) {
    return false;
  }
  if (rep.ok && (rep.falseBeliefCount > 0 || rep.failures.length > 0 || rep.totalQuestions === 0 || rep.scoreRatio < rep.minAccuracyBar)) {
    return false;
  }
  if (!rep.falseBeliefs.every((fb) => isCleanSec5String(fb))) return false;
  if (!rep.failures.every((f) => isCleanSec5String(f))) return false;
  for (const r of rep.results) {
    if (!r || typeof r !== 'object' || !isCleanSec5String(r.questionId) || !isCleanSec5String(r.detail)) {
      return false;
    }
    if (typeof r.observed === 'string' && !screenTextFailClosed(r.observed).ok) {
      return false;
    }
  }
  if (rep.llmJudgeAssessment !== null) {
    const j = rep.llmJudgeAssessment;
    if (
      !j ||
      typeof j !== 'object' ||
      j.epistemicLabel !== 'inferred' ||
      j.epistemicTag !== '[Inferred]' ||
      j.renderedAsProjectObservedEvidence !== false ||
      j.authorizesRelease !== false ||
      j.satisfiesV0HumanWalkthroughGate !== false ||
      !isCleanSec5String(j.summary) ||
      !j.summary.startsWith('[Inferred] ') ||
      !isCleanSec5String(j.judgeModel) ||
      j.judgeModel.trim().length === 0 ||
      !isCleanSec5String(j.declaredProviderId) ||
      j.declaredProviderId.trim().length === 0 ||
      !isCleanSec5String(j.evaluatedAt) ||
      !Array.isArray(j.detectedFalseBeliefs) ||
      !j.detectedFalseBeliefs.every((fb) => isCleanSec5String(fb))
    ) {
      return false;
    }
    if (rep.ok && j.detectedFalseBeliefs.length > 0) {
      return false;
    }
  }
  return true;
}

/**
 * Strict budget & surface-digest cache gate:
 * - Hard-caps `maxModelCalls` at `MAX_BENCHMARK_MODEL_CALLS_CAP` (4) per run.
 * - Returns `cacheHit: true, shouldRun: false, modelCallsBudget: 0` when a verified,
 *   SEC-5-clean cached entry matches `(surfaceDigest, projectId, snapshotRevision,
 *   questionBankDigest, projectionDigest, executionProfile, benchmarkVersion)` and `force` is false.
 */
export function evaluateBenchmarkCacheGate(input: {
  readonly key: BenchmarkCacheKey;
  readonly cachedEntry?: BenchmarkCacheEntry | null;
  readonly maxModelCalls?: number;
  readonly force?: boolean;
}): BenchmarkCacheGateDecision {
  const requestedCap = input.maxModelCalls ?? DEFAULT_BENCHMARK_MAX_MODEL_CALLS;
  if (!Number.isInteger(requestedCap) || requestedCap < 0 || requestedCap > MAX_BENCHMARK_MODEL_CALLS_CAP) {
    return {
      ok: false,
      shouldRun: false,
      cacheHit: false,
      reason: `Budget guard fail-closed: maxModelCalls (${String(requestedCap)}) must be an integer in [0, ${MAX_BENCHMARK_MODEL_CALLS_CAP}].`,
    };
  }
  if (!input.force && input.cachedEntry && isValidCachedEntryForKey(input.cachedEntry, input.key)) {
    return {
      ok: true,
      shouldRun: false,
      cacheHit: true,
      modelCallsBudget: 0,
      cachedEntry: input.cachedEntry,
      reason: `Surface digest (${input.key.surfaceDigest.slice(0, 12)}) unchanged for ${input.key.projectId}@${input.key.snapshotRevision} [${input.key.executionProfile}]; reusing cached non-release benchmark result (0 model calls).`,
    };
  }
  return {
    ok: true,
    shouldRun: true,
    cacheHit: false,
    modelCallsBudget: requestedCap,
    reason: input.force
      ? `Manual --force override requested; running budgeted non-release benchmark (cap: ${requestedCap} model calls).`
      : `Presentation surface digest, snapshot, or execution profile changed; running budgeted non-release benchmark (cap: ${requestedCap} model calls).`,
  };
}
