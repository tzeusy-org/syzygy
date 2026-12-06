import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { encodeCanonicalJson } from '@syzygy/polaris-generation-core/live';
import { deepFreeze, isRecord, sha256 } from '@syzygy/support';
import { NotARegularFileError, PastBoundError, readBoundedFile } from './check-record-read.js';

/** R21 S1 — Local human-panel sitting schema, deterministic blinding model, and atomic disk store
 * (`syzygy-5dhm.101`, moving R21 `syzygy-5dhm.98`).
 *
 * Design invariants:
 * - Owner-alone default (VIS-4 hard rule): single-reader (`readerId: 'owner'`, `readerMode: 'owner-only'`).
 *   Multi-user access is an owner-class decision under VIS-4 and is refused fail-closed here.
 * - Deterministic blinded presentation: `polaris` and `full-reach` are presented as `Arm A` / `Arm B`
 *   derived deterministically from the sitting key; the stored record maps each blind arm unambiguously
 *   to its true benchmark arm (`polaris` | `full-reach`).
 * - Epistemic discipline (VIS-2): human panel answers, ratings, and preferences are recorded as `Observed`
 *   evidence of that reader; model answers remain `Inferred`.
 * - Familiarity scale: closed 3-point scale (`unfamiliar` | `somewhat-familiar` | `familiar`) so
 *   downstream agreement reports can stratify with and without familiar samples.
 * - Cost accounting: `panelMinutes` is a non-negative finite duration recorded for R3's cost line.
 * - Fail-closed atomic storage: stores records per reader and per arm under a local state directory
 *   outside any Git worktree, refuses symlinks/traversal/overwrites/oversized reads, and never touches the network.
 */

export const HUMAN_PANEL_SITTING_FORMAT = 'polaris-benchmark-human-panel-sitting/1' as const;
export const HUMAN_PANEL_ARM_RECORD_FORMAT = 'polaris-benchmark-human-panel-arm/1' as const;

export const DEFAULT_PANEL_READER_ID = 'owner' as const;
export const PANEL_READER_MODE = 'owner-only' as const;

export const PANEL_TRUE_ARMS = Object.freeze(['polaris', 'full-reach'] as const);
export type PanelTrueArm = (typeof PANEL_TRUE_ARMS)[number];

export const PANEL_BLIND_ARMS = Object.freeze(['arm-a', 'arm-b'] as const);
export type PanelBlindArm = (typeof PANEL_BLIND_ARMS)[number];

export const PANEL_FAMILIARITY_LEVELS = Object.freeze([
  'unfamiliar',
  'somewhat-familiar',
  'familiar',
] as const);
export type PanelFamiliarity = (typeof PANEL_FAMILIARITY_LEVELS)[number];

export const PANEL_PREFERENCE_CHOICES = Object.freeze([
  'polaris',
  'full-reach',
  'no-preference',
] as const);
export type PanelPreference = (typeof PANEL_PREFERENCE_CHOICES)[number];

export const PANEL_BLIND_PREFERENCE_CHOICES = Object.freeze([
  'arm-a',
  'arm-b',
  'no-preference',
] as const);
export type PanelBlindPreference = (typeof PANEL_BLIND_PREFERENCE_CHOICES)[number];

export const PANEL_RATING_MIN = 1 as const;
export const PANEL_RATING_MAX = 5 as const;
export const PANEL_MAX_MINUTES = 1440 as const;
export const PANEL_MAX_ANSWER_CHARS = 8_000 as const;
export const PANEL_MAX_QUESTIONS = 100 as const;
export const PANEL_MAX_RECORD_BYTES = 2_097_152 as const;
const PANEL_CANONICAL_JSON_LIMITS = Object.freeze({
  maxBytes: PANEL_MAX_RECORD_BYTES,
  maxNodes: 10_000,
  maxDepth: 16,
});

const HEX40 = /^[0-9a-f]{40}$/u;
const HEX64 = /^[0-9a-f]{64}$/u;
const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/u;

const SITTING_ROOT_KEYS: ReadonlySet<string> = new Set([
  'format',
  'sittingId',
  'readerId',
  'readerMode',
  'epistemicLabel',
  'passId',
  'repository',
  'commit',
  'questionFileSha256',
  'familiarity',
  'panelMinutes',
  'blinding',
  'arms',
  'preference',
  'recordedAt',
  'recordSha256',
]);

const ARM_ROOT_KEYS: ReadonlySet<string> = new Set([
  'format',
  'sittingId',
  'readerId',
  'readerMode',
  'passId',
  'repository',
  'commit',
  'questionFileSha256',
  'arm',
  'blindLabel',
  'epistemicLabel',
  'answers',
  'firstScreen',
  'recordedAt',
]);

const BLINDING_KEYS: ReadonlySet<string> = new Set(['seedSha256', 'blindToTrue']);
const PREFERENCE_KEYS: ReadonlySet<string> = new Set(['blindChoice', 'chosenArm', 'epistemicLabel']);
const FIRST_SCREEN_KEYS: ReadonlySet<string> = new Set(['trust', 'clarity']);

const compareCodeUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function unexpectedKeys(record: Record<string, unknown>, allowed: ReadonlySet<string>): string[] {
  return Object.keys(record).filter((k) => !allowed.has(k)).sort(compareCodeUnits);
}

// ---- Question & Sitting Setup ----

export interface PanelQuestion {
  readonly id: string;
  readonly prompt: string;
}

export interface PanelArmContent {
  readonly arm: PanelTrueArm;
  /** Neutral display summary / first-screen excerpt shown to the reader without revealing arm identity. */
  readonly firstScreenSummary: string;
  /** Optional neutral reading body / notes for the blind arm. */
  readonly readingMaterial?: string;
}

export interface PanelSittingSpec {
  readonly passId: string;
  readonly repository: string;
  readonly commit: string;
  readonly questionFileSha256: string;
  readonly questions: readonly PanelQuestion[];
  readonly readerId?: string;
  readonly multiUserRequested?: boolean;
  /** Optional per-sitting salt mixed into the deterministic blind arm assignment. */
  readonly blindingSalt?: string;
  /** Optional arm presentation content (first-screen summary / reading material) for the local page. */
  readonly armContents?: Readonly<Record<PanelTrueArm, PanelArmContent>>;
}

export interface BlindArmMapping {
  readonly seedSha256: string;
  readonly blindToTrue: Readonly<Record<PanelBlindArm, PanelTrueArm>>;
  readonly trueToBlind: Readonly<Record<PanelTrueArm, PanelBlindArm>>;
}

export interface BlindedArmView {
  readonly blindId: PanelBlindArm;
  readonly displayLabel: 'Arm A' | 'Arm B';
  readonly firstScreenSummary: string;
  readonly readingMaterial?: string;
}

export interface BlindedSittingView {
  readonly sittingId: string;
  readonly passId: string;
  readonly repository: string;
  readonly commit: string;
  readonly questionFileSha256: string;
  readonly readerId: typeof DEFAULT_PANEL_READER_ID;
  readonly readerMode: typeof PANEL_READER_MODE;
  readonly questions: readonly PanelQuestion[];
  readonly blindArms: readonly [BlindedArmView, BlindedArmView];
  readonly familiarityScale: readonly PanelFamiliarity[];
  readonly ratingScale: { readonly min: typeof PANEL_RATING_MIN; readonly max: typeof PANEL_RATING_MAX };
}

// ---- Stored Record Types ----

export interface FirstScreenRating {
  readonly trust: number;
  readonly clarity: number;
}

export interface PanelArmRecord {
  readonly format: typeof HUMAN_PANEL_ARM_RECORD_FORMAT;
  readonly sittingId: string;
  readonly readerId: typeof DEFAULT_PANEL_READER_ID;
  readonly readerMode: typeof PANEL_READER_MODE;
  readonly passId: string;
  readonly repository: string;
  readonly commit: string;
  readonly questionFileSha256: string;
  readonly arm: PanelTrueArm;
  readonly blindLabel: PanelBlindArm;
  readonly epistemicLabel: 'Observed';
  readonly answers: Readonly<Record<string, string>>;
  readonly firstScreen: FirstScreenRating;
  readonly recordedAt: string;
}

export interface PanelSittingRecord {
  readonly format: typeof HUMAN_PANEL_SITTING_FORMAT;
  readonly sittingId: string;
  readonly readerId: typeof DEFAULT_PANEL_READER_ID;
  readonly readerMode: typeof PANEL_READER_MODE;
  readonly epistemicLabel: 'Observed';
  readonly passId: string;
  readonly repository: string;
  readonly commit: string;
  readonly questionFileSha256: string;
  readonly familiarity: PanelFamiliarity;
  readonly panelMinutes: number;
  readonly blinding: {
    readonly seedSha256: string;
    readonly blindToTrue: Readonly<Record<PanelBlindArm, PanelTrueArm>>;
  };
  readonly arms: Readonly<Record<PanelTrueArm, PanelArmRecord>>;
  readonly preference: {
    readonly blindChoice: PanelBlindPreference;
    readonly chosenArm: PanelPreference;
    readonly epistemicLabel: 'Observed';
  };
  readonly recordedAt: string;
  readonly recordSha256: string;
}

// ---- Submission Types ----

export interface BlindArmSubmission {
  readonly answers: Readonly<Record<string, string>>;
  readonly firstScreen: FirstScreenRating;
}

export interface BlindPanelSubmission {
  readonly readerId?: string;
  readonly multiUserRequested?: boolean;
  readonly familiarity: unknown;
  readonly panelMinutes: unknown;
  readonly blindAnswers: Readonly<Record<PanelBlindArm, BlindArmSubmission>>;
  readonly blindPreference: unknown;
  readonly recordedAt: string;
}

export type PanelValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly refusals: readonly string[] };

// ---- VIS-4 Single-Reader Enforcement ----

/** Enforce VIS-4 owner-alone default: refuse any non-owner reader or multi-user mode fail-closed. */
export function panelReaderPolicyRefusals(input: {
  readonly readerId?: unknown;
  readonly multiUserRequested?: unknown;
}): string[] {
  const refusals: string[] = [];
  if (input.multiUserRequested === true) {
    refusals.push('multi-user panel access is refused: inviting other readers on the tailnet is an owner-class decision under VIS-4; this panel runs in owner-only mode');
  }
  const readerId = input.readerId ?? DEFAULT_PANEL_READER_ID;
  if (typeof readerId !== 'string' || readerId !== DEFAULT_PANEL_READER_ID) {
    refusals.push(`readerId ${JSON.stringify(readerId)} is refused: panel is single-reader owner-only by default (VIS-4); only readerId "${DEFAULT_PANEL_READER_ID}" is permitted`);
  }
  return refusals;
}

// ---- Spec Validation & Deterministic Blinding ----

export function panelSittingSpecRefusals(spec: unknown): string[] {
  if (!isRecord(spec)) return ['$: sitting spec must be an object'];
  const out: string[] = [];
  out.push(...panelReaderPolicyRefusals({
    readerId: spec['readerId'],
    multiUserRequested: spec['multiUserRequested'],
  }));

  if (typeof spec['passId'] !== 'string' || !SAFE_SEGMENT.test(spec['passId'])) {
    out.push('$.passId: must be a safe non-empty identifier (alphanumeric, dot, underscore, hyphen)');
  }
  if (typeof spec['repository'] !== 'string' || spec['repository'].trim().length === 0) {
    out.push('$.repository: must be a non-empty string');
  }
  if (typeof spec['commit'] !== 'string' || !HEX40.test(spec['commit'])) {
    out.push('$.commit: must be a 40-character lower-case hex commit id');
  }
  if (typeof spec['questionFileSha256'] !== 'string' || !HEX64.test(spec['questionFileSha256'])) {
    out.push('$.questionFileSha256: must be a 64-character lower-case hex digest');
  }
  if (spec['blindingSalt'] !== undefined && (typeof spec['blindingSalt'] !== 'string' || spec['blindingSalt'].length > 256)) {
    out.push('$.blindingSalt: when present, must be a string of at most 256 characters');
  }

  const questions = spec['questions'];
  if (!Array.isArray(questions) || questions.length === 0 || questions.length > PANEL_MAX_QUESTIONS) {
    out.push(`$.questions: must be a non-empty array of at most ${PANEL_MAX_QUESTIONS} questions`);
  } else {
    const seenIds = new Set<string>();
    questions.forEach((q, idx) => {
      if (!isRecord(q)) {
        out.push(`$.questions[${idx}]: must be an object`);
        return;
      }
      if (typeof q['id'] !== 'string' || !SAFE_SEGMENT.test(q['id'])) {
        out.push(`$.questions[${idx}].id: must be a safe non-empty question id`);
      } else if (seenIds.has(q['id'])) {
        out.push(`$.questions[${idx}].id: duplicate question id "${q['id']}"`);
      } else {
        seenIds.add(q['id']);
      }
      if (typeof q['prompt'] !== 'string' || q['prompt'].trim().length === 0) {
        out.push(`$.questions[${idx}].prompt: must be a non-empty question prompt`);
      }
    });
  }

  const armContents = spec['armContents'];
  if (armContents !== undefined) {
    if (!isRecord(armContents)) {
      out.push('$.armContents: when present, must be an object keyed by polaris and full-reach');
    } else {
      for (const arm of PANEL_TRUE_ARMS) {
        const content = armContents[arm];
        if (!isRecord(content) || content['arm'] !== arm || typeof content['firstScreenSummary'] !== 'string' || content['firstScreenSummary'].trim().length === 0) {
          out.push(`$.armContents.${arm}: must provide matching arm and non-empty firstScreenSummary`);
        }
      }
    }
  }

  return out;
}

/** Deterministic sitting id bound to passId, repository, commit, questionFileSha256, and readerId. */
export function deriveSittingId(spec: Pick<PanelSittingSpec, 'passId' | 'repository' | 'commit' | 'questionFileSha256' | 'readerId'>): string {
  const readerId = spec.readerId ?? DEFAULT_PANEL_READER_ID;
  const key = [
    'polaris-human-panel-sitting-id/1',
    readerId,
    spec.passId,
    spec.repository,
    spec.commit,
    spec.questionFileSha256,
  ].join('\0');
  return `sitting-${sha256(key).slice(0, 16)}`;
}

/** Deterministic blinded arm mapping (`arm-a` / `arm-b` <-> `polaris` / `full-reach`) from the sitting seed. */
export function deriveBlindArmMapping(
  spec: Pick<PanelSittingSpec, 'passId' | 'repository' | 'commit' | 'questionFileSha256' | 'readerId' | 'blindingSalt'>,
): BlindArmMapping {
  const readerId = spec.readerId ?? DEFAULT_PANEL_READER_ID;
  const seedPayload = [
    'polaris-human-panel-blind/1',
    readerId,
    spec.passId,
    spec.repository,
    spec.commit,
    spec.questionFileSha256,
    spec.blindingSalt ?? '',
  ].join('\0');
  const seedSha256 = sha256(seedPayload);
  const firstByte = Number.parseInt(seedSha256.slice(0, 2), 16);
  const polarisFirst = (firstByte & 1) === 0;
  const blindToTrue: Readonly<Record<PanelBlindArm, PanelTrueArm>> = polarisFirst
    ? { 'arm-a': 'polaris', 'arm-b': 'full-reach' }
    : { 'arm-a': 'full-reach', 'arm-b': 'polaris' };
  const trueToBlind: Readonly<Record<PanelTrueArm, PanelBlindArm>> = polarisFirst
    ? { polaris: 'arm-a', 'full-reach': 'arm-b' }
    : { polaris: 'arm-b', 'full-reach': 'arm-a' };
  return deepFreeze({ seedSha256, blindToTrue, trueToBlind });
}

/** Build the blinded view handed to the human answer page before submission.
 * Never includes true arm names (`polaris` / `full-reach`) or the blinding seed. */
export function buildBlindedSittingView(spec: PanelSittingSpec): PanelValidationResult<BlindedSittingView> {
  const refusals = panelSittingSpecRefusals(spec);
  if (refusals.length > 0) return { ok: false, refusals };

  const sittingId = deriveSittingId(spec);
  const mapping = deriveBlindArmMapping(spec);

  const makeArmView = (blindId: PanelBlindArm, displayLabel: 'Arm A' | 'Arm B'): BlindedArmView => {
    const trueArm = mapping.blindToTrue[blindId];
    const content = spec.armContents?.[trueArm];
    return {
      blindId,
      displayLabel,
      firstScreenSummary: content?.firstScreenSummary ?? `First screen for ${displayLabel} (provided locally beside this form).`,
      ...(content?.readingMaterial === undefined ? {} : { readingMaterial: content.readingMaterial }),
    };
  };

  return {
    ok: true,
    value: deepFreeze({
      sittingId,
      passId: spec.passId,
      repository: spec.repository,
      commit: spec.commit,
      questionFileSha256: spec.questionFileSha256,
      readerId: DEFAULT_PANEL_READER_ID,
      readerMode: PANEL_READER_MODE,
      questions: spec.questions.map((q) => ({ id: q.id, prompt: q.prompt })),
      blindArms: [makeArmView('arm-a', 'Arm A'), makeArmView('arm-b', 'Arm B')] as const,
      familiarityScale: [...PANEL_FAMILIARITY_LEVELS],
      ratingScale: { min: PANEL_RATING_MIN, max: PANEL_RATING_MAX },
    }),
  };
}

export function unblindPreference(
  blindChoice: PanelBlindPreference,
  blindToTrue: Readonly<Record<PanelBlindArm, PanelTrueArm>>,
): PanelPreference {
  if (blindChoice === 'no-preference') return 'no-preference';
  return blindToTrue[blindChoice];
}

// ---- Record Digest & Validation ----

function isFamiliarity(value: unknown): value is PanelFamiliarity {
  return typeof value === 'string' && (PANEL_FAMILIARITY_LEVELS as readonly string[]).includes(value);
}

function isBlindPreference(value: unknown): value is PanelBlindPreference {
  return typeof value === 'string' && (PANEL_BLIND_PREFERENCE_CHOICES as readonly string[]).includes(value);
}

function isPreference(value: unknown): value is PanelPreference {
  return typeof value === 'string' && (PANEL_PREFERENCE_CHOICES as readonly string[]).includes(value);
}

function isRatingInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= PANEL_RATING_MIN && value <= PANEL_RATING_MAX;
}

function isPanelMinutes(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= PANEL_MAX_MINUTES;
}

function isTrueArm(value: unknown): value is PanelTrueArm {
  return typeof value === 'string' && (PANEL_TRUE_ARMS as readonly string[]).includes(value);
}

function isBlindArm(value: unknown): value is PanelBlindArm {
  return typeof value === 'string' && (PANEL_BLIND_ARMS as readonly string[]).includes(value);
}

/** Deterministic SHA-256 over a sitting record (excluding `recordSha256`), using the shared canonical JSON encoder. */
export function panelSittingDigest(record: Omit<PanelSittingRecord, 'recordSha256'>): string {
  return sha256(encodeCanonicalJson(record, PANEL_CANONICAL_JSON_LIMITS));
}

/** Validate a blind human-panel submission against the sitting spec, unblind the arms deterministically,
 * and build a frozen, digest-sealed `PanelSittingRecord`. Fails closed on any missing or invalid field. */
export function buildPanelSittingRecord(
  spec: PanelSittingSpec,
  submission: BlindPanelSubmission,
): PanelValidationResult<PanelSittingRecord> {
  const refusals: string[] = [];
  const specRefusals = panelSittingSpecRefusals(spec);
  refusals.push(...specRefusals);

  if (!isRecord(submission)) {
    refusals.push('$.submission: must be an object');
    return { ok: false, refusals };
  }

  refusals.push(...panelReaderPolicyRefusals({
    readerId: submission.readerId,
    multiUserRequested: submission.multiUserRequested,
  }));

  if (!isFamiliarity(submission.familiarity)) {
    refusals.push(`$.familiarity: must be one of ${PANEL_FAMILIARITY_LEVELS.join(', ')}`);
  }
  if (!isPanelMinutes(submission.panelMinutes)) {
    refusals.push(`$.panelMinutes: must be a finite non-negative number <= ${PANEL_MAX_MINUTES}`);
  }
  if (!isBlindPreference(submission.blindPreference)) {
    refusals.push(`$.blindPreference: must be one of ${PANEL_BLIND_PREFERENCE_CHOICES.join(', ')}`);
  }
  if (typeof submission.recordedAt !== 'string' || !ISO_UTC.test(submission.recordedAt) || Number.isNaN(Date.parse(submission.recordedAt))) {
    refusals.push('$.recordedAt: must be a valid ISO-8601 UTC timestamp');
  }

  if (!isRecord(submission.blindAnswers)) {
    refusals.push('$.blindAnswers: must be an object with entries for arm-a and arm-b');
    return { ok: false, refusals };
  }

  const extraBlindKeys = Object.keys(submission.blindAnswers).filter((k) => !isBlindArm(k));
  if (extraBlindKeys.length > 0) {
    refusals.push(`$.blindAnswers: unexpected arm key(s): ${extraBlindKeys.sort(compareCodeUnits).join(', ')}`);
  }

  // Only inspect arm answers against `spec.questions` when `spec` itself passed validation,
  // so a malformed `spec.questions` can never throw a TypeError.
  if (specRefusals.length > 0) {
    return { ok: false, refusals };
  }

  const normalizedByBlind = validateBlindArmsInput(spec.questions, submission.blindAnswers, refusals);
  if (refusals.length > 0 || normalizedByBlind === undefined) {
    return { ok: false, refusals };
  }

  const sittingId = deriveSittingId(spec);
  const mapping = deriveBlindArmMapping(spec);
  const recordedAt = submission.recordedAt;

  const makeArmRecord = (trueArm: PanelTrueArm): PanelArmRecord => {
    const blindLabel = mapping.trueToBlind[trueArm];
    const submitted = normalizedByBlind[blindLabel];
    return {
      format: HUMAN_PANEL_ARM_RECORD_FORMAT,
      sittingId,
      readerId: DEFAULT_PANEL_READER_ID,
      readerMode: PANEL_READER_MODE,
      passId: spec.passId,
      repository: spec.repository,
      commit: spec.commit,
      questionFileSha256: spec.questionFileSha256,
      arm: trueArm,
      blindLabel,
      epistemicLabel: 'Observed',
      answers: submitted.answers,
      firstScreen: submitted.firstScreen,
      recordedAt,
    };
  };

  const blindChoice = submission.blindPreference as PanelBlindPreference;
  const chosenArm = unblindPreference(blindChoice, mapping.blindToTrue);

  const unsigned: Omit<PanelSittingRecord, 'recordSha256'> = {
    format: HUMAN_PANEL_SITTING_FORMAT,
    sittingId,
    readerId: DEFAULT_PANEL_READER_ID,
    readerMode: PANEL_READER_MODE,
    epistemicLabel: 'Observed',
    passId: spec.passId,
    repository: spec.repository,
    commit: spec.commit,
    questionFileSha256: spec.questionFileSha256,
    familiarity: submission.familiarity as PanelFamiliarity,
    panelMinutes: submission.panelMinutes as number,
    blinding: {
      seedSha256: mapping.seedSha256,
      blindToTrue: mapping.blindToTrue,
    },
    arms: {
      polaris: makeArmRecord('polaris'),
      'full-reach': makeArmRecord('full-reach'),
    },
    preference: {
      blindChoice,
      chosenArm,
      epistemicLabel: 'Observed',
    },
    recordedAt,
  };

  const recordSha256 = panelSittingDigest(unsigned);
  return {
    ok: true,
    value: deepFreeze({
      ...unsigned,
      recordSha256,
    }),
  };
}

function validateBlindArmsInput(
  questions: readonly PanelQuestion[],
  blindAnswers: Record<string, unknown>,
  refusals: string[],
): Record<PanelBlindArm, { readonly answers: Record<string, string>; readonly firstScreen: FirstScreenRating }> | undefined {
  const expectedIds = new Set(questions.map((q) => q.id));
  const result: Partial<Record<PanelBlindArm, { readonly answers: Record<string, string>; readonly firstScreen: FirstScreenRating }>> = {};

  for (const blindArm of PANEL_BLIND_ARMS) {
    const entry = blindAnswers[blindArm];
    const at = `$.blindAnswers.${blindArm}`;
    if (!isRecord(entry)) {
      refusals.push(`${at}: must be an object with answers and firstScreen ratings`);
      continue;
    }

    const firstScreen = entry['firstScreen'];
    let validFirstScreen: FirstScreenRating | undefined;
    if (!isRecord(firstScreen)) {
      refusals.push(`${at}.firstScreen: must be an object with integer trust and clarity ratings (${PANEL_RATING_MIN}-${PANEL_RATING_MAX})`);
    } else {
      const extraFs = unexpectedKeys(firstScreen, FIRST_SCREEN_KEYS);
      if (extraFs.length > 0) {
        refusals.push(`${at}.firstScreen: unexpected key(s): ${extraFs.join(', ')}`);
      }
      if (!isRatingInt(firstScreen['trust'])) {
        refusals.push(`${at}.firstScreen.trust: must be an integer between ${PANEL_RATING_MIN} and ${PANEL_RATING_MAX}`);
      }
      if (!isRatingInt(firstScreen['clarity'])) {
        refusals.push(`${at}.firstScreen.clarity: must be an integer between ${PANEL_RATING_MIN} and ${PANEL_RATING_MAX}`);
      }
      if (extraFs.length === 0 && isRatingInt(firstScreen['trust']) && isRatingInt(firstScreen['clarity'])) {
        validFirstScreen = { trust: firstScreen['trust'], clarity: firstScreen['clarity'] };
      }
    }

    const answers = entry['answers'];
    const normalizedAnswers: Record<string, string> = {};
    if (!isRecord(answers)) {
      refusals.push(`${at}.answers: must be an object keyed by frozen question id`);
    } else {
      for (const key of Object.keys(answers)) {
        if (!expectedIds.has(key)) {
          refusals.push(`${at}.answers.${key}: unknown question id`);
        }
      }
      for (const question of questions) {
        const rawAnswer = answers[question.id];
        if (typeof rawAnswer !== 'string' || rawAnswer.trim().length === 0) {
          refusals.push(`${at}.answers.${question.id}: required answer must be a non-empty string`);
        } else if (rawAnswer.length > PANEL_MAX_ANSWER_CHARS) {
          refusals.push(`${at}.answers.${question.id}: answer exceeds ${PANEL_MAX_ANSWER_CHARS} characters`);
        } else {
          normalizedAnswers[question.id] = rawAnswer.trim();
        }
      }
    }

    if (validFirstScreen !== undefined) {
      result[blindArm] = { answers: normalizedAnswers, firstScreen: validFirstScreen };
    }
  }

  if (result['arm-a'] === undefined || result['arm-b'] === undefined) return undefined;
  return { 'arm-a': result['arm-a'], 'arm-b': result['arm-b'] };
}

/** Validate a stored per-arm record (`PanelArmRecord`). */
export function panelArmRecordRefusals(value: unknown, expectedArm?: PanelTrueArm): string[] {
  if (!isRecord(value)) return ['$: arm record must be a JSON object'];
  const out: string[] = [];

  const extraRoot = unexpectedKeys(value, ARM_ROOT_KEYS);
  if (extraRoot.length > 0) {
    out.push(`$: unexpected key(s): ${extraRoot.join(', ')}`);
  }

  if (value['format'] !== HUMAN_PANEL_ARM_RECORD_FORMAT) out.push(`$.format: expected ${HUMAN_PANEL_ARM_RECORD_FORMAT}`);
  if (typeof value['sittingId'] !== 'string' || !SAFE_SEGMENT.test(value['sittingId'])) out.push('$.sittingId: must be a safe identifier');
  out.push(...panelReaderPolicyRefusals({ readerId: value['readerId'] }));
  if (value['readerMode'] !== PANEL_READER_MODE) out.push(`$.readerMode: expected ${PANEL_READER_MODE}`);
  if (typeof value['passId'] !== 'string' || !SAFE_SEGMENT.test(value['passId'])) out.push('$.passId: must be a safe identifier');
  if (typeof value['repository'] !== 'string' || value['repository'].trim().length === 0) out.push('$.repository: must be a non-empty string');
  if (typeof value['commit'] !== 'string' || !HEX40.test(value['commit'])) out.push('$.commit: must be 40 lower-case hex digits');
  if (typeof value['questionFileSha256'] !== 'string' || !HEX64.test(value['questionFileSha256'])) out.push('$.questionFileSha256: must be 64 lower-case hex digits');
  if (!isTrueArm(value['arm'])) {
    out.push(`$.arm: must be one of ${PANEL_TRUE_ARMS.join(', ')}`);
  } else if (expectedArm !== undefined && value['arm'] !== expectedArm) {
    out.push(`$.arm: expected ${expectedArm}, got ${value['arm']}`);
  }
  if (!isBlindArm(value['blindLabel'])) out.push(`$.blindLabel: must be one of ${PANEL_BLIND_ARMS.join(', ')}`);
  if (value['epistemicLabel'] !== 'Observed') out.push('$.epistemicLabel: human answers must be labeled Observed');
  if (typeof value['recordedAt'] !== 'string' || !ISO_UTC.test(value['recordedAt']) || Number.isNaN(Date.parse(value['recordedAt']))) {
    out.push('$.recordedAt: must be a valid ISO-8601 UTC timestamp');
  }

  if (
    typeof value['sittingId'] === 'string' &&
    typeof value['passId'] === 'string' &&
    typeof value['repository'] === 'string' &&
    typeof value['commit'] === 'string' &&
    typeof value['questionFileSha256'] === 'string' &&
    typeof value['readerId'] === 'string'
  ) {
    const expectedSittingId = deriveSittingId({
      passId: value['passId'],
      repository: value['repository'],
      commit: value['commit'],
      questionFileSha256: value['questionFileSha256'],
      readerId: value['readerId'],
    });
    if (value['sittingId'] !== expectedSittingId) {
      out.push(`$.sittingId: expected ${expectedSittingId}, got ${value['sittingId']}`);
    }
  }

  const firstScreen = value['firstScreen'];
  if (!isRecord(firstScreen)) {
    out.push(`$.firstScreen: trust and clarity must be integers between ${PANEL_RATING_MIN} and ${PANEL_RATING_MAX}`);
  } else {
    const extraFs = unexpectedKeys(firstScreen, FIRST_SCREEN_KEYS);
    if (extraFs.length > 0) {
      out.push(`$.firstScreen: unexpected key(s): ${extraFs.join(', ')}`);
    }
    if (!isRatingInt(firstScreen['trust']) || !isRatingInt(firstScreen['clarity'])) {
      out.push(`$.firstScreen: trust and clarity must be integers between ${PANEL_RATING_MIN} and ${PANEL_RATING_MAX}`);
    }
  }

  const answers = value['answers'];
  if (!isRecord(answers) || Object.keys(answers).length === 0) {
    out.push('$.answers: must be a non-empty map of question id to answer text');
  } else {
    const entries = Object.entries(answers);
    if (entries.length > PANEL_MAX_QUESTIONS) {
      out.push(`$.answers: contains ${entries.length} entries, exceeding maximum of ${PANEL_MAX_QUESTIONS}`);
    }
    for (const [qId, ans] of entries) {
      if (!SAFE_SEGMENT.test(qId)) out.push(`$.answers.${qId}: invalid question id`);
      if (typeof ans !== 'string' || ans.trim().length === 0 || ans.length > PANEL_MAX_ANSWER_CHARS) {
        out.push(`$.answers.${qId}: answer must be a non-empty string within ${PANEL_MAX_ANSWER_CHARS} characters`);
      }
    }
  }

  return out;
}

/** Validate a stored sitting record (`PanelSittingRecord`), including exact key sets,
 * derived sittingId verification, blinding bijection, unblinded preference consistency,
 * per-arm agreement, and SHA-256 seal integrity. */
export function panelSittingRecordRefusals(value: unknown): string[] {
  if (!isRecord(value)) return ['$: sitting record must be a JSON object'];
  const out: string[] = [];

  const extraRoot = unexpectedKeys(value, SITTING_ROOT_KEYS);
  if (extraRoot.length > 0) {
    out.push(`$: unexpected key(s): ${extraRoot.join(', ')}`);
  }

  if (value['format'] !== HUMAN_PANEL_SITTING_FORMAT) out.push(`$.format: expected ${HUMAN_PANEL_SITTING_FORMAT}`);
  if (typeof value['sittingId'] !== 'string' || !SAFE_SEGMENT.test(value['sittingId'])) out.push('$.sittingId: must be a safe identifier');
  out.push(...panelReaderPolicyRefusals({ readerId: value['readerId'] }));
  if (value['readerMode'] !== PANEL_READER_MODE) out.push(`$.readerMode: expected ${PANEL_READER_MODE}`);
  if (value['epistemicLabel'] !== 'Observed') out.push('$.epistemicLabel: human sitting must be labeled Observed');
  if (typeof value['passId'] !== 'string' || !SAFE_SEGMENT.test(value['passId'])) out.push('$.passId: must be a safe identifier');
  if (typeof value['repository'] !== 'string' || value['repository'].trim().length === 0) out.push('$.repository: must be a non-empty string');
  if (typeof value['commit'] !== 'string' || !HEX40.test(value['commit'])) out.push('$.commit: must be 40 lower-case hex digits');
  if (typeof value['questionFileSha256'] !== 'string' || !HEX64.test(value['questionFileSha256'])) out.push('$.questionFileSha256: must be 64 lower-case hex digits');
  if (!isFamiliarity(value['familiarity'])) out.push(`$.familiarity: must be one of ${PANEL_FAMILIARITY_LEVELS.join(', ')}`);
  if (!isPanelMinutes(value['panelMinutes'])) out.push(`$.panelMinutes: must be a finite non-negative number <= ${PANEL_MAX_MINUTES}`);
  if (typeof value['recordedAt'] !== 'string' || !ISO_UTC.test(value['recordedAt']) || Number.isNaN(Date.parse(value['recordedAt']))) {
    out.push('$.recordedAt: must be a valid ISO-8601 UTC timestamp');
  }

  if (
    typeof value['sittingId'] === 'string' &&
    typeof value['passId'] === 'string' &&
    typeof value['repository'] === 'string' &&
    typeof value['commit'] === 'string' &&
    typeof value['questionFileSha256'] === 'string' &&
    typeof value['readerId'] === 'string'
  ) {
    const expectedSittingId = deriveSittingId({
      passId: value['passId'],
      repository: value['repository'],
      commit: value['commit'],
      questionFileSha256: value['questionFileSha256'],
      readerId: value['readerId'],
    });
    if (value['sittingId'] !== expectedSittingId) {
      out.push(`$.sittingId: expected ${expectedSittingId}, got ${value['sittingId']}`);
    }
  }

  let blindToTrue: Record<PanelBlindArm, PanelTrueArm> | undefined;
  const blinding = value['blinding'];
  if (!isRecord(blinding)) {
    out.push('$.blinding: must be an object');
  } else {
    const extraBlinding = unexpectedKeys(blinding, BLINDING_KEYS);
    if (extraBlinding.length > 0) {
      out.push(`$.blinding: unexpected key(s): ${extraBlinding.join(', ')}`);
    }
    if (typeof blinding['seedSha256'] !== 'string' || !HEX64.test(blinding['seedSha256'])) {
      out.push('$.blinding.seedSha256: must be 64 lower-case hex digits');
    }
    const map = blinding['blindToTrue'];
    if (!isRecord(map) || !isTrueArm(map['arm-a']) || !isTrueArm(map['arm-b']) || map['arm-a'] === map['arm-b'] || Object.keys(map).length !== 2) {
      out.push('$.blinding.blindToTrue: must be a bijection from arm-a/arm-b to polaris/full-reach');
    } else {
      blindToTrue = { 'arm-a': map['arm-a'], 'arm-b': map['arm-b'] };
    }
  }

  const arms = value['arms'];
  if (!isRecord(arms)) {
    out.push('$.arms: must be an object keyed by polaris and full-reach');
  } else {
    const extraArms = Object.keys(arms).filter((k) => !isTrueArm(k));
    if (extraArms.length > 0) out.push(`$.arms: unexpected arm key(s): ${extraArms.sort(compareCodeUnits).join(', ')}`);
    const questionKeySets: string[] = [];
    for (const arm of PANEL_TRUE_ARMS) {
      const armRecord = arms[arm];
      for (const err of panelArmRecordRefusals(armRecord, arm)) {
        out.push(`$.arms.${arm} (${err})`);
      }
      if (isRecord(armRecord)) {
        if (armRecord['sittingId'] !== value['sittingId']) out.push(`$.arms.${arm}.sittingId: must match sittingId`);
        if (armRecord['passId'] !== value['passId']) out.push(`$.arms.${arm}.passId: must match passId`);
        if (armRecord['repository'] !== value['repository']) out.push(`$.arms.${arm}.repository: must match repository`);
        if (armRecord['commit'] !== value['commit']) out.push(`$.arms.${arm}.commit: must match commit`);
        if (armRecord['questionFileSha256'] !== value['questionFileSha256']) out.push(`$.arms.${arm}.questionFileSha256: must match questionFileSha256`);
        if (blindToTrue !== undefined && isBlindArm(armRecord['blindLabel']) && blindToTrue[armRecord['blindLabel']] !== arm) {
          out.push(`$.arms.${arm}.blindLabel: inconsistent with blinding.blindToTrue`);
        }
        if (isRecord(armRecord['answers'])) {
          questionKeySets.push(Object.keys(armRecord['answers']).sort(compareCodeUnits).join('\0'));
        }
      }
    }
    if (questionKeySets.length === 2 && questionKeySets[0] !== questionKeySets[1]) {
      out.push('$.arms: polaris and full-reach must answer the exact same question id set');
    }
  }

  const pref = value['preference'];
  if (!isRecord(pref)) {
    out.push('$.preference: must be an object');
  } else {
    const extraPref = unexpectedKeys(pref, PREFERENCE_KEYS);
    if (extraPref.length > 0) {
      out.push(`$.preference: unexpected key(s): ${extraPref.join(', ')}`);
    }
    if (!isBlindPreference(pref['blindChoice'])) out.push(`$.preference.blindChoice: must be one of ${PANEL_BLIND_PREFERENCE_CHOICES.join(', ')}`);
    if (!isPreference(pref['chosenArm'])) out.push(`$.preference.chosenArm: must be one of ${PANEL_PREFERENCE_CHOICES.join(', ')}`);
    if (pref['epistemicLabel'] !== 'Observed') out.push('$.preference.epistemicLabel: must be Observed');
    if (blindToTrue !== undefined && isBlindPreference(pref['blindChoice']) && isPreference(pref['chosenArm'])) {
      const expected = unblindPreference(pref['blindChoice'], blindToTrue);
      if (pref['chosenArm'] !== expected) {
        out.push(`$.preference.chosenArm: expected ${expected} for blindChoice ${pref['blindChoice']}, got ${pref['chosenArm']}`);
      }
    }
  }

  const digest = value['recordSha256'];
  if (typeof digest !== 'string' || !HEX64.test(digest)) {
    out.push('$.recordSha256: must be 64 lower-case hex digits');
  } else if (out.length === 0) {
    const { recordSha256: _ignored, ...unsigned } = value as unknown as PanelSittingRecord;
    const expectedDigest = panelSittingDigest(unsigned);
    if (digest !== expectedDigest) {
      out.push('$.recordSha256: digest does not match record contents');
    }
  }

  return out;
}

// ---- Familiarity Stratification & R3 Cost Summary ----

export interface PanelFamiliaritySummary {
  readonly totalSittings: number;
  readonly unfamiliarCount: number;
  readonly somewhatFamiliarCount: number;
  readonly familiarCount: number;
  readonly totalPanelMinutes: number;
  readonly allSittingIds: readonly string[];
  readonly withoutFamiliarSittingIds: readonly string[];
  readonly unfamiliarOnlySittingIds: readonly string[];
}

/** Summarize stored sittings by familiarity stratum and total panel minutes (for R3's cost line). */
export function summarizePanelSittings(sittings: readonly PanelSittingRecord[]): PanelFamiliaritySummary {
  let unfamiliarCount = 0;
  let somewhatFamiliarCount = 0;
  let familiarCount = 0;
  let totalPanelMinutes = 0;
  const allSittingIds: string[] = [];
  const withoutFamiliarSittingIds: string[] = [];
  const unfamiliarOnlySittingIds: string[] = [];

  for (const sitting of sittings) {
    allSittingIds.push(sitting.sittingId);
    totalPanelMinutes += sitting.panelMinutes;
    if (sitting.familiarity === 'unfamiliar') {
      unfamiliarCount += 1;
      withoutFamiliarSittingIds.push(sitting.sittingId);
      unfamiliarOnlySittingIds.push(sitting.sittingId);
    } else if (sitting.familiarity === 'somewhat-familiar') {
      somewhatFamiliarCount += 1;
      withoutFamiliarSittingIds.push(sitting.sittingId);
    } else {
      familiarCount += 1;
    }
  }

  return deepFreeze({
    totalSittings: sittings.length,
    unfamiliarCount,
    somewhatFamiliarCount,
    familiarCount,
    totalPanelMinutes,
    allSittingIds,
    withoutFamiliarSittingIds,
    unfamiliarOnlySittingIds,
  });
}

// ---- Fail-Closed Atomic Disk Store ----

export type PanelStoreErrorKind =
  | 'invalid-path'
  | 'symlink-refused'
  | 'inside-git-repo'
  | 'sitting-already-exists'
  | 'invalid-record'
  | 'record-too-large'
  | 'not-found'
  | 'io-error';

export type PanelStoreResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly kind: PanelStoreErrorKind; readonly why: string };

export interface PanelStoreOptions {
  /** Absolute path to the local panel state directory (never inside a Git checkout). */
  readonly panelDir: string;
}

export interface StoredSittingPaths {
  readonly sittingFile: string;
  readonly armFiles: Readonly<Record<PanelTrueArm, string>>;
  readonly recordSha256: string;
}

function errnoCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | null)?.code;
}

function isInsideGitWorktree(targetDir: string): boolean {
  let current = path.resolve(targetDir);
  for (;;) {
    const gitMarker = path.join(current, '.git');
    try {
      fs.lstatSync(gitMarker);
      return true;
    } catch (error) {
      if (errnoCode(error) !== 'ENOENT') return true;
    }
    const parent = path.dirname(current);
    if (parent === current) return false;
    current = parent;
  }
}

function validateSafeSegment(segment: string, label: string): PanelStoreResult<string> {
  if (typeof segment !== 'string' || !SAFE_SEGMENT.test(segment) || segment === '.' || segment === '..') {
    return { ok: false, kind: 'invalid-path', why: `${label} must be a safe path segment (no traversal or separators)` };
  }
  return { ok: true, value: segment };
}

function verifyNoSymlinkAncestors(existingDir: string): PanelStoreResult<string> {
  const parsed = path.parse(existingDir);
  const rel = path.relative(parsed.root, existingDir);
  const parts = rel === '' ? [] : rel.split(path.sep).filter((p) => p.length > 0);
  let cursor = parsed.root;

  for (const part of parts) {
    cursor = path.join(cursor, part);
    try {
      const stat = fs.lstatSync(cursor);
      if (stat.isSymbolicLink()) {
        return { ok: false, kind: 'symlink-refused', why: `refusing symbolic link ancestor at ${cursor}` };
      }
      if (!stat.isDirectory()) {
        return { ok: false, kind: 'invalid-path', why: `expected directory at ${cursor}` };
      }
    } catch (error) {
      return { ok: false, kind: 'io-error', why: `cannot inspect ancestor ${cursor}: ${error instanceof Error ? error.message : String(error)}` };
    }
  }

  let real: string;
  try {
    real = fs.realpathSync(existingDir);
  } catch (error) {
    return { ok: false, kind: 'io-error', why: `cannot resolve realpath of ${existingDir}: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (real !== existingDir) {
    return { ok: false, kind: 'symlink-refused', why: `refusing symlinked path ${existingDir} (resolves to ${real})` };
  }
  return { ok: true, value: real };
}

function ensureNoSymlinkPath(baseDir: string, segments: readonly string[], create: boolean): PanelStoreResult<string> {
  if (!path.isAbsolute(baseDir) || baseDir.includes('\0')) {
    return { ok: false, kind: 'invalid-path', why: 'panelDir must be an absolute path without NUL bytes' };
  }
  const resolvedBase = path.resolve(baseDir);

  // Walk upward to find the deepest existing ancestor, collecting any missing tail components.
  const missingBaseParts: string[] = [];
  let existingAncestor = resolvedBase;
  for (;;) {
    try {
      fs.lstatSync(existingAncestor);
      break;
    } catch (error) {
      if (errnoCode(error) !== 'ENOENT') {
        return { ok: false, kind: 'io-error', why: `cannot inspect ${existingAncestor}: ${error instanceof Error ? error.message : String(error)}` };
      }
      const parent = path.dirname(existingAncestor);
      if (parent === existingAncestor) {
        return { ok: false, kind: 'not-found', why: `panelDir root ${existingAncestor} does not exist` };
      }
      missingBaseParts.unshift(path.basename(existingAncestor));
      existingAncestor = parent;
    }
  }

  // Verify every existing ancestor component is a real directory (not a symlink).
  const ancestorCheck = verifyNoSymlinkAncestors(existingAncestor);
  if (!ancestorCheck.ok) return ancestorCheck;
  const realAncestor = ancestorCheck.value;

  // Enforce Git-worktree exclusion on both the logical path and the resolved real ancestor.
  if (isInsideGitWorktree(resolvedBase) || isInsideGitWorktree(realAncestor)) {
    return { ok: false, kind: 'inside-git-repo', why: 'panelDir must be a local state directory outside any Git repository worktree' };
  }

  // Create any missing components of `resolvedBase` one by one without `recursive: true`.
  if (missingBaseParts.length > 0) {
    if (!create) {
      return { ok: false, kind: 'not-found', why: `panelDir ${resolvedBase} does not exist` };
    }
    let next = existingAncestor;
    for (const part of missingBaseParts) {
      next = path.join(next, part);
      try {
        fs.mkdirSync(next, { mode: 0o700 });
      } catch (mkdirError) {
        if (errnoCode(mkdirError) !== 'EEXIST') {
          return { ok: false, kind: 'io-error', why: `failed to create directory ${next}: ${mkdirError instanceof Error ? mkdirError.message : String(mkdirError)}` };
        }
      }
      let stat: fs.Stats;
      try {
        stat = fs.lstatSync(next);
      } catch (statError) {
        return { ok: false, kind: 'io-error', why: `cannot inspect ${next}: ${statError instanceof Error ? statError.message : String(statError)}` };
      }
      if (stat.isSymbolicLink()) {
        return { ok: false, kind: 'symlink-refused', why: `refusing symbolic link at ${next}` };
      }
      if (!stat.isDirectory()) {
        return { ok: false, kind: 'invalid-path', why: `expected directory at ${next}` };
      }
    }
  }

  // Re-verify `resolvedBase` realpath and Git-worktree containment after creation.
  const baseCheck = verifyNoSymlinkAncestors(resolvedBase);
  if (!baseCheck.ok) return baseCheck;
  if (isInsideGitWorktree(baseCheck.value)) {
    return { ok: false, kind: 'inside-git-repo', why: 'panelDir resolves inside a Git repository worktree' };
  }

  let current = resolvedBase;
  for (const segment of segments) {
    const check = validateSafeSegment(segment, 'path segment');
    if (!check.ok) return check;
    current = path.join(current, segment);
    try {
      const stat = fs.lstatSync(current);
      if (stat.isSymbolicLink()) {
        return { ok: false, kind: 'symlink-refused', why: `refusing symbolic link at ${current}` };
      }
      if (!stat.isDirectory()) {
        return { ok: false, kind: 'invalid-path', why: `expected directory at ${current}` };
      }
    } catch (error) {
      if (errnoCode(error) === 'ENOENT' && create) {
        try {
          fs.mkdirSync(current, { mode: 0o700 });
        } catch (mkdirError) {
          if (errnoCode(mkdirError) !== 'EEXIST') {
            return { ok: false, kind: 'io-error', why: `failed to create directory ${current}: ${mkdirError instanceof Error ? mkdirError.message : String(mkdirError)}` };
          }
        }
        const stat = fs.lstatSync(current);
        if (stat.isSymbolicLink() || !stat.isDirectory()) {
          return { ok: false, kind: 'symlink-refused', why: `refusing non-directory or symlink at ${current}` };
        }
      } else if (errnoCode(error) === 'ENOENT') {
        return { ok: false, kind: 'not-found', why: `directory ${current} does not exist` };
      } else {
        return { ok: false, kind: 'io-error', why: `cannot inspect ${current}: ${error instanceof Error ? error.message : String(error)}` };
      }
    }
  }

  return { ok: true, value: current };
}

/** Write a file exclusively and atomically: random-nonce temp file (`wx`, 0600) + fsync +
 * non-overwriting `linkSync` + unlink temp. Refuses symlinks and existing files without overwriting. */
function writeFileAtomicExclusive(targetPath: string, content: string): PanelStoreResult<void> {
  // Refuse if target already exists (including dangling symlink).
  try {
    const existing = fs.lstatSync(targetPath);
    if (existing.isSymbolicLink()) {
      return { ok: false, kind: 'symlink-refused', why: `refusing symbolic link at ${targetPath}` };
    }
    return { ok: false, kind: 'sitting-already-exists', why: `record already exists at ${targetPath}; refusing silent overwrite` };
  } catch (error) {
    if (errnoCode(error) !== 'ENOENT') {
      return { ok: false, kind: 'io-error', why: `cannot stat ${targetPath}: ${error instanceof Error ? error.message : String(error)}` };
    }
  }

  const dir = path.dirname(targetPath);
  const base = path.basename(targetPath);
  const nonce = randomBytes(12).toString('hex');
  const tempPath = path.join(dir, `.${base}.${nonce}.tmp`);

  let fd: number | undefined;
  let tempCreated = false;
  let phase: 'open' | 'write' | 'link' | 'unlink' = 'open';
  try {
    fd = fs.openSync(tempPath, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
    tempCreated = true;
    phase = 'write';
    fs.writeFileSync(fd, content, { encoding: 'utf8' });
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;

    // `linkSync` fails with EEXIST if `targetPath` appeared concurrently — never silently overwrites.
    phase = 'link';
    fs.linkSync(tempPath, targetPath);
    phase = 'unlink';
    fs.unlinkSync(tempPath);
    tempCreated = false;
    return { ok: true, value: undefined };
  } catch (error) {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
    if (tempCreated) {
      try { fs.unlinkSync(tempPath); } catch { /* ignore */ }
    }
    if (phase === 'link' && errnoCode(error) === 'EEXIST') {
      return { ok: false, kind: 'sitting-already-exists', why: `record already exists at ${targetPath}; refusing silent overwrite` };
    }
    return { ok: false, kind: 'io-error', why: `atomic write failed for ${targetPath}: ${error instanceof Error ? error.message : String(error)}` };
  }
}

function readRegularUtf8File(filePath: string): PanelStoreResult<string> {
  try {
    const stat = fs.lstatSync(filePath);
    if (stat.isSymbolicLink()) {
      return { ok: false, kind: 'symlink-refused', why: `refusing symbolic link at ${filePath}` };
    }
    if (!stat.isFile()) {
      return { ok: false, kind: 'invalid-path', why: `${filePath} is not a regular file` };
    }
    const bytes = readBoundedFile(filePath, PANEL_MAX_RECORD_BYTES, { followLink: false });
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { ok: true, value: text };
  } catch (error) {
    if (error instanceof PastBoundError) {
      return { ok: false, kind: 'record-too-large', why: `record at ${filePath} exceeds maximum size of ${PANEL_MAX_RECORD_BYTES} bytes` };
    }
    if (error instanceof NotARegularFileError) {
      return { ok: false, kind: 'symlink-refused', why: `refusing non-regular file or symbolic link at ${filePath}` };
    }
    if (errnoCode(error) === 'ENOENT') {
      return { ok: false, kind: 'not-found', why: `record not found at ${filePath}` };
    }
    if (errnoCode(error) === 'ELOOP') {
      return { ok: false, kind: 'symlink-refused', why: `refusing symbolic link at ${filePath}` };
    }
    return { ok: false, kind: 'io-error', why: `failed to read ${filePath}: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/** Atomically store a validated human-panel sitting record per reader and per arm:
 * - `<panelDir>/readers/<readerId>/sittings/<sittingId>/arms/polaris.json`
 * - `<panelDir>/readers/<readerId>/sittings/<sittingId>/arms/full-reach.json`
 * - `<panelDir>/readers/<readerId>/sittings/<sittingId>/sitting.json`
 * Never overwrites an existing sitting. Refuses symlinks, traversal, invalid records, and Git worktrees. */
export function writePanelSitting(
  options: PanelStoreOptions,
  record: PanelSittingRecord,
): PanelStoreResult<StoredSittingPaths> {
  const refusals = panelSittingRecordRefusals(record);
  if (refusals.length > 0) {
    return { ok: false, kind: 'invalid-record', why: `sitting record refused: ${refusals[0]}` };
  }

  const sittingDir = ensureNoSymlinkPath(
    options.panelDir,
    ['readers', record.readerId, 'sittings', record.sittingId],
    true,
  );
  if (!sittingDir.ok) return sittingDir;

  const armsDir = ensureNoSymlinkPath(
    options.panelDir,
    ['readers', record.readerId, 'sittings', record.sittingId, 'arms'],
    true,
  );
  if (!armsDir.ok) return armsDir;

  const sittingFile = path.join(sittingDir.value, 'sitting.json');
  const polarisFile = path.join(armsDir.value, 'polaris.json');
  const fullReachFile = path.join(armsDir.value, 'full-reach.json');

  // Pre-check sitting file so we never write partial arm files if the sitting already exists.
  try {
    const existing = fs.lstatSync(sittingFile);
    if (existing.isSymbolicLink()) {
      return { ok: false, kind: 'symlink-refused', why: `refusing symbolic link at ${sittingFile}` };
    }
    return { ok: false, kind: 'sitting-already-exists', why: `sitting ${record.sittingId} already exists for reader ${record.readerId}` };
  } catch (error) {
    if (errnoCode(error) !== 'ENOENT') {
      return { ok: false, kind: 'io-error', why: `cannot inspect ${sittingFile}: ${error instanceof Error ? error.message : String(error)}` };
    }
  }

  const wPolaris = writeFileAtomicExclusive(polarisFile, `${JSON.stringify(record.arms.polaris, null, 2)}\n`);
  if (!wPolaris.ok) return wPolaris;

  const wFullReach = writeFileAtomicExclusive(fullReachFile, `${JSON.stringify(record.arms['full-reach'], null, 2)}\n`);
  if (!wFullReach.ok) {
    try { fs.unlinkSync(polarisFile); } catch { /* ignore rollback error */ }
    return wFullReach;
  }

  const wSitting = writeFileAtomicExclusive(sittingFile, `${JSON.stringify(record, null, 2)}\n`);
  if (!wSitting.ok) {
    try { fs.unlinkSync(polarisFile); } catch { /* ignore rollback error */ }
    try { fs.unlinkSync(fullReachFile); } catch { /* ignore rollback error */ }
    return wSitting;
  }

  return {
    ok: true,
    value: deepFreeze({
      sittingFile,
      armFiles: {
        polaris: polarisFile,
        'full-reach': fullReachFile,
      },
      recordSha256: record.recordSha256,
    }),
  };
}

/** Read and verify one stored sitting record for a reader. */
export function readPanelSitting(
  options: PanelStoreOptions,
  readerId: string,
  sittingId: string,
): PanelStoreResult<PanelSittingRecord> {
  const policyRefusals = panelReaderPolicyRefusals({ readerId });
  if (policyRefusals.length > 0) {
    return { ok: false, kind: 'invalid-record', why: policyRefusals[0]! };
  }
  const sittingCheck = validateSafeSegment(sittingId, 'sittingId');
  if (!sittingCheck.ok) return sittingCheck;

  const sittingDir = ensureNoSymlinkPath(options.panelDir, ['readers', readerId, 'sittings', sittingId], false);
  if (!sittingDir.ok) return sittingDir;

  const sittingFile = path.join(sittingDir.value, 'sitting.json');
  const raw = readRegularUtf8File(sittingFile);
  if (!raw.ok) return raw;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.value);
  } catch {
    return { ok: false, kind: 'invalid-record', why: `sitting record at ${sittingFile} is not valid JSON` };
  }
  const refusals = panelSittingRecordRefusals(parsed);
  if (refusals.length > 0) {
    return { ok: false, kind: 'invalid-record', why: `stored sitting record invalid: ${refusals[0]}` };
  }
  const record = parsed as PanelSittingRecord;
  if (record.sittingId !== sittingId || record.readerId !== readerId) {
    return { ok: false, kind: 'invalid-record', why: 'stored sitting identity does not match requested readerId/sittingId' };
  }
  return { ok: true, value: deepFreeze(record) };
}

/** Read and verify one stored per-arm record for a reader and sitting. */
export function readPanelArmRecord(
  options: PanelStoreOptions,
  readerId: string,
  sittingId: string,
  arm: PanelTrueArm,
): PanelStoreResult<PanelArmRecord> {
  const policyRefusals = panelReaderPolicyRefusals({ readerId });
  if (policyRefusals.length > 0) {
    return { ok: false, kind: 'invalid-record', why: policyRefusals[0]! };
  }
  if (!isTrueArm(arm)) {
    return { ok: false, kind: 'invalid-record', why: `unknown arm ${String(arm)}` };
  }
  const sittingCheck = validateSafeSegment(sittingId, 'sittingId');
  if (!sittingCheck.ok) return sittingCheck;

  const armsDir = ensureNoSymlinkPath(options.panelDir, ['readers', readerId, 'sittings', sittingId, 'arms'], false);
  if (!armsDir.ok) return armsDir;

  const armFile = path.join(armsDir.value, `${arm}.json`);
  const raw = readRegularUtf8File(armFile);
  if (!raw.ok) return raw;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.value);
  } catch {
    return { ok: false, kind: 'invalid-record', why: `arm record at ${armFile} is not valid JSON` };
  }
  const refusals = panelArmRecordRefusals(parsed, arm);
  if (refusals.length > 0) {
    return { ok: false, kind: 'invalid-record', why: `stored arm record invalid: ${refusals[0]}` };
  }
  const record = parsed as PanelArmRecord;
  if (record.sittingId !== sittingId || record.readerId !== readerId) {
    return { ok: false, kind: 'invalid-record', why: 'stored arm identity does not match requested readerId/sittingId' };
  }
  return { ok: true, value: deepFreeze(record) };
}

/** List all stored sitting IDs for a reader in ascending code-unit order. */
export function listPanelSittings(
  options: PanelStoreOptions,
  readerId: string = DEFAULT_PANEL_READER_ID,
): PanelStoreResult<readonly string[]> {
  const policyRefusals = panelReaderPolicyRefusals({ readerId });
  if (policyRefusals.length > 0) {
    return { ok: false, kind: 'invalid-record', why: policyRefusals[0]! };
  }
  const sittingsDir = ensureNoSymlinkPath(options.panelDir, ['readers', readerId, 'sittings'], false);
  if (!sittingsDir.ok) {
    if (sittingsDir.kind === 'not-found') return { ok: true, value: Object.freeze([]) };
    return sittingsDir;
  }

  try {
    const entries = fs.readdirSync(sittingsDir.value, { withFileTypes: true });
    const ids: string[] = [];
    for (const entry of entries) {
      const fullPath = path.join(sittingsDir.value, entry.name);
      const stat = fs.lstatSync(fullPath);
      if (stat.isSymbolicLink()) {
        return { ok: false, kind: 'symlink-refused', why: `refusing symbolic link in sittings directory: ${fullPath}` };
      }
      if (stat.isDirectory() && SAFE_SEGMENT.test(entry.name)) {
        ids.push(entry.name);
      }
    }
    ids.sort(compareCodeUnits);
    return { ok: true, value: Object.freeze(ids) };
  } catch (error) {
    return { ok: false, kind: 'io-error', why: `failed to list sittings: ${error instanceof Error ? error.message : String(error)}` };
  }
}
