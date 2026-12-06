import { readConfigurationDetectors, readScopeDetectors } from '@syzygy/polaris-generation-core/live';
import { isRecord, sha256 } from '@syzygy/support';
import { compileDetectors, detectSecrets, type SecretDetector } from '@syzygy/three-surface-poc-core/screening';
import { DIMENSIONS, type Dimension, type Opponent, type TermOutcome } from './benchmark-win-rule.js';
import { BENCHMARK_VERDICT_FORMAT_V4, type BenchmarkVerdictV4 } from './benchmark-win-rule-v4.js';
import { corpusRefusals, corpusSeal, type Corpus, type CorpusEntry } from './corpus.js';

/** Full-reach plain arm for pursuit 2026-11-21b R1 slice 6 (`syzygy-5dhm.100`).
 *
 * Implements the 2026-11-21 owner decision ("Everything except detector matches",
 * `docs/pursuits/2026-11-21b-vision-pursuit.md` and `docs/polaris-generation/BENCHMARK.md`):
 * - Applies ONLY to public corpus repositories (fail-closed refusal for non-corpus, private, or synthetic entries).
 * - Omits every file matched by ANY unchanged secret detector of the bound dossier policy
 *   (policy detectors + scope detectors + configuration detectors), whether matched on path or body,
 *   plus non-UTF-8 / binary-NUL blobs (unscreenable under UTF-8 secret detectors per SEC-5) and non-regular entries.
 * - Retains every other regular UTF-8 file from the pinned commit (including files that equal-reach drops
 *   for denied-path, unknown-extraction-class, or active-content).
 * - Enforces explicit arm naming on every published benchmark result and refuses mixed-arm conflation.
 *
 * Pure: reads no file and starts no process. Never weakens secret detection or SEC-5. */

export const FULL_REACH_ARM = 'full-reach' as const;
export const EQUAL_REACH_ARM = 'equal-reach' as const;
export const BENCHMARK_ARMS = Object.freeze([
  'polaris',
  'equal-reach',
  'full-reach',
  'budget-matched',
  'source-reader',
  'maintainer-docs',
] as const);
export type BenchmarkArm = (typeof BENCHMARK_ARMS)[number];

export const PLAIN_OPPONENT_ARMS: readonly Opponent[] = Object.freeze([
  'equal-reach',
  'full-reach',
  'budget-matched',
]);

export const FULL_REACH_MANIFEST_FORMAT = 'polaris-benchmark-full-reach-manifest/1' as const;
export const PUBLISHED_BENCHMARK_RESULTS_FORMAT = 'polaris-benchmark-published-results/1' as const;

export const FULL_REACH_OMISSION_REASONS = Object.freeze([
  'secret-detector-match',
  'not-utf8-or-binary',
  'not-a-regular-file',
] as const);
export type FullReachOmissionReason = (typeof FULL_REACH_OMISSION_REASONS)[number];

const HEX40 = /^[0-9a-f]{40}$/u;
const HEX64 = /^[0-9a-f]{64}$/u;
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const compareCodeUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// ---- Public corpus eligibility gate ----

export interface PublicCorpusMatch {
  readonly entry: CorpusEntry;
  readonly corpus: {
    readonly format: Corpus['format'];
    readonly version: number;
    readonly sealSha256: string;
  };
}

export type PublicCorpusCheck =
  | { readonly ok: true; readonly match: PublicCorpusMatch }
  | { readonly ok: false; readonly why: string };

/** Fail-closed public corpus gate: permits ONLY a verified, sealed corpus entry whose visibility is `public`
 * and whose exact repository URL and 40-hex pinned commit match. Refuses non-corpus, private, synthetic,
 * unpinned, or unsealed subjects. */
export function checkPublicCorpusSubject(corpus: unknown, repository: string, commit: string): PublicCorpusCheck {
  if (typeof repository !== 'string' || repository.length === 0) {
    return { ok: false, why: 'subject repository must be a non-empty URL' };
  }
  if (typeof commit !== 'string' || !HEX40.test(commit)) {
    return { ok: false, why: 'subject commit must be a 40-character lower-case hex commit id' };
  }
  const refusals = corpusRefusals(corpus);
  if (refusals.length > 0) {
    return { ok: false, why: `corpus document refused: ${refusals[0]}` };
  }
  const typed = corpus as Corpus;
  const expectedSeal = corpusSeal(typed);
  if (typed.seal.sha256 !== expectedSeal) {
    return { ok: false, why: 'corpus seal digest does not match its sealed members' };
  }
  const found = typed.entries.find((entry) => entry.repository === repository);
  if (found === undefined) {
    return { ok: false, why: `repository ${repository} is not in the corpus; full-reach arm permits public corpus repositories only` };
  }
  if (found.visibility !== 'public') {
    return { ok: false, why: `corpus entry ${found.id} (${found.repository}) has visibility ${found.visibility}; full-reach arm permits public corpus repositories only` };
  }
  if (found.commit !== commit) {
    return { ok: false, why: `corpus entry ${found.id} (${found.repository}) is pinned to ${found.commit}, not ${commit}` };
  }
  return {
    ok: true,
    match: {
      entry: found,
      corpus: {
        format: typed.format,
        version: typed.version,
        sealSha256: typed.seal.sha256,
      },
    },
  };
}

// ---- Full-reach secret-detector-only screen ----

export interface FullReachDetectorCounts {
  readonly policy: number;
  readonly scope: number;
  readonly configuration: number;
  readonly total: number;
}

export interface FullReachDetectorScreen {
  readonly policyId: string;
  readonly policyVersion: string;
  readonly policySha256: string;
  readonly detectorCounts: FullReachDetectorCounts;
  /** True when ANY unchanged secret detector (policy + scope + configuration) matches `text`. */
  readonly matchesSecret: (text: string) => boolean;
}

export type FullReachScreenLoad =
  | { readonly ok: true; readonly screen: FullReachDetectorScreen }
  | { readonly ok: false; readonly why: string };

/** Compile ALL unchanged secret detectors from the bound dossier declared-source policy
 * (base policy detectors + scopeDetectors + configurationDetectors). Never weakens detection;
 * fails closed if the policy is unreadable, malformed, has zero detectors, or fails to compile. */
export function buildFullReachDetectorScreen(policyBytes: Uint8Array): FullReachScreenLoad {
  const refuse = (why: string): FullReachScreenLoad => ({ ok: false, why: `full-reach detector screen refused: ${why}` });
  let doc: unknown;
  try {
    doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(policyBytes));
  } catch {
    return refuse('policy bytes are not strict UTF-8 JSON');
  }
  if (!isRecord(doc) || typeof doc['policyId'] !== 'string' || doc['policyId'].length === 0
    || typeof doc['policyVersion'] !== 'string' || doc['policyVersion'].length === 0) {
    return refuse('policy identity (policyId / policyVersion) is unreadable');
  }
  const scope = doc['publicSourceScope'];
  if (!isRecord(scope)) return refuse('policy carries no publicSourceScope');
  if (!Array.isArray(doc['detectors']) || doc['detectors'].length === 0) {
    return refuse('policy carries no base secret detectors');
  }
  const policyDetectors = doc['detectors'] as readonly unknown[];
  const policyDetectorIds = policyDetectors.flatMap((d) => (isRecord(d) && typeof d['id'] === 'string' ? [d['id']] : []));
  if (policyDetectorIds.length !== policyDetectors.length) {
    return refuse('a base secret detector has no string id');
  }
  const scopeRead = readScopeDetectors(scope, policyDetectorIds);
  if (!scopeRead.ok) return refuse(scopeRead.why);
  if (scopeRead.detectors.length === 0) {
    return refuse('policy carries no scopeDetectors');
  }
  const allDetectorIds = [...policyDetectorIds, ...scopeRead.detectors.map((d) => d.id)];
  const configRead = readConfigurationDetectors(scope, allDetectorIds);
  if (!configRead.ok) return refuse(configRead.why);
  if (configRead.detectors.length === 0) {
    return refuse('policy carries no configurationDetectors');
  }

  const combined: readonly SecretDetector[] = [
    ...(policyDetectors as readonly SecretDetector[]),
    ...(scopeRead.detectors as readonly SecretDetector[]),
    ...(configRead.detectors as readonly SecretDetector[]),
  ];
  let compiled: ReturnType<typeof compileDetectors>;
  try {
    compiled = compileDetectors({ detectors: combined });
  } catch (error) {
    return refuse(`detectors failed to compile (${error instanceof Error ? error.message : 'invalid'})`);
  }
  const detectorCounts: FullReachDetectorCounts = {
    policy: policyDetectors.length,
    scope: scopeRead.detectors.length,
    configuration: configRead.detectors.length,
    total: combined.length,
  };
  return {
    ok: true,
    screen: {
      policyId: doc['policyId'],
      policyVersion: doc['policyVersion'],
      policySha256: sha256(policyBytes),
      detectorCounts,
      matchesSecret: (text: string): boolean => detectSecrets(compiled, text) !== undefined,
    },
  };
}

// ---- Tree entry classification ----

export interface FullReachTreeEntry {
  readonly mode: string;
  readonly type: string;
  readonly oid: string;
  readonly path: string;
}

export type FullReachClassification =
  | { readonly outcome: 'keep'; readonly bytes: Uint8Array; readonly sha256: string }
  | { readonly outcome: 'omit'; readonly reason: FullReachOmissionReason; readonly pathSensitive: boolean }
  | { readonly outcome: 'refuse'; readonly why: string };

/** Validate that a repository-relative POSIX path is safe to materialize and never touches `.git` or escapes `--out`. */
export function unsafePathReason(repositoryPath: string): string | undefined {
  if (repositoryPath.length === 0) return 'empty repository path';
  if (repositoryPath.startsWith('/')) return 'absolute repository path';
  if (repositoryPath.includes('\0')) return 'repository path contains NUL byte';
  if (repositoryPath.includes('\n') || repositoryPath.includes('\r')) return 'repository path contains line break';
  if (repositoryPath.includes('\\')) return 'repository path contains backslash';
  const parts = repositoryPath.split('/');
  for (const part of parts) {
    if (part === '' || part === '.' || part === '..') return 'repository path contains traversal or empty segment';
    if (part.toLowerCase() === '.git') return 'repository path contains .git metadata entry';
  }
  return undefined;
}

/** Classify one Git tree entry for the full-reach plain arm:
 * - Refuses unsafe paths (traversal, `.git`, NUL, newlines).
 * - Omits non-regular entries (symlinks 120000, submodules 160000, non-blobs).
 * - Omits any file whose path OR UTF-8 body matches ANY secret detector (`secret-detector-match`).
 * - Fails closed on non-UTF-8 or NUL-byte (binary-ambiguous) blobs (`not-utf8-or-binary`) per SEC-5.
 * - Fails closed (refuses) if any secret detector or blob read throws an error.
 * - Retains every other regular UTF-8 file byte-for-byte (including files equal-reach drops for
 *   denied-path, unknown-extraction-class, or active-content). */
export function classifyFullReachEntry(
  screen: Pick<FullReachDetectorScreen, 'matchesSecret'>,
  entry: FullReachTreeEntry,
  bytesOf: (entry: FullReachTreeEntry) => Uint8Array,
): FullReachClassification {
  const pathProblem = unsafePathReason(entry.path);
  if (pathProblem !== undefined) return { outcome: 'refuse', why: pathProblem };

  if (entry.type !== 'blob' || entry.mode === '120000') {
    return { outcome: 'omit', reason: 'not-a-regular-file', pathSensitive: false };
  }
  if (entry.mode !== '100644' && entry.mode !== '100755') {
    return { outcome: 'omit', reason: 'not-a-regular-file', pathSensitive: false };
  }

  let pathMatched: boolean;
  try {
    pathMatched = screen.matchesSecret(entry.path);
  } catch {
    return { outcome: 'refuse', why: 'secret detector failed while screening a path' };
  }
  if (pathMatched) {
    return { outcome: 'omit', reason: 'secret-detector-match', pathSensitive: true };
  }

  let bytes: Uint8Array;
  try {
    bytes = bytesOf(entry);
  } catch {
    return { outcome: 'refuse', why: 'blob bytes could not be read' };
  }

  // SEC-5 fail-closed: NUL bytes (including UTF-16LE/BE encodings) and invalid UTF-8 cannot be
  // reliably attested clean by UTF-8 secret detectors.
  if (bytes.includes(0)) {
    return { outcome: 'omit', reason: 'not-utf8-or-binary', pathSensitive: false };
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { outcome: 'omit', reason: 'not-utf8-or-binary', pathSensitive: false };
  }

  let bodyMatched: boolean;
  try {
    bodyMatched = screen.matchesSecret(text);
  } catch {
    return { outcome: 'refuse', why: 'secret detector failed while screening a body' };
  }
  if (bodyMatched) {
    return { outcome: 'omit', reason: 'secret-detector-match', pathSensitive: false };
  }

  return { outcome: 'keep', bytes, sha256: sha256(bytes) };
}

// ---- Tree digest and verifiable manifest ----

export interface RetainedFileDigest {
  readonly path: string;
  readonly sha256: string;
}

/** Deterministic SHA-256 over sorted `<path>\0<sha256>\n` lines for the retained full-reach tree. */
export function fullReachTreeDigest(files: readonly RetainedFileDigest[]): string {
  const sorted = [...files].sort((a, b) => compareCodeUnits(a.path, b.path));
  const payload = sorted.map((file) => `${file.path}\0${file.sha256}\n`).join('');
  return sha256(payload);
}

export interface FullReachManifest {
  readonly format: typeof FULL_REACH_MANIFEST_FORMAT;
  readonly arm: typeof FULL_REACH_ARM;
  readonly subject: {
    readonly corpusId: string;
    readonly repository: string;
    readonly visibility: 'public';
    readonly commit: string;
  };
  readonly corpus: {
    readonly format: Corpus['format'];
    readonly version: number;
    readonly sealSha256: string;
  };
  readonly policy: {
    readonly path: string;
    readonly policyId: string;
    readonly policyVersion: string;
    readonly sha256: string;
    readonly detectorCounts: FullReachDetectorCounts;
  };
  readonly counts: {
    readonly filesInCommit: number;
    readonly filesRetained: number;
    readonly retainedBytes: number;
    readonly filesOmitted: number;
    readonly omittedByReason: Readonly<Record<FullReachOmissionReason, number>>;
  };
  /** Sorted SHA-256 digests of omitted secret-flagged paths; raw paths are never emitted so a path
   * containing a secret payload cannot leak into logs or manifests. */
  readonly omittedSecretPathDigests: readonly string[];
  readonly treeDigest: string;
  readonly outGitMetadataOmitted: true;
}

/** Validate a full-reach manifest; returns an empty list when valid, or every refusal reason. */
export function fullReachManifestRefusals(value: unknown, corpus?: Corpus): string[] {
  if (!isRecord(value)) return ['$: manifest must be a JSON object'];
  const out: string[] = [];
  if (value['format'] !== FULL_REACH_MANIFEST_FORMAT) out.push(`$.format: expected ${FULL_REACH_MANIFEST_FORMAT}`);
  if (value['arm'] !== FULL_REACH_ARM) out.push(`$.arm: expected ${FULL_REACH_ARM}`);
  if (value['outGitMetadataOmitted'] !== true) out.push('$.outGitMetadataOmitted: must be true');

  const subject = value['subject'];
  let subjectRepo: string | undefined;
  let subjectCommit: string | undefined;
  let subjectCorpusId: string | undefined;
  if (!isRecord(subject)) {
    out.push('$.subject: must be an object');
  } else {
    if (typeof subject['corpusId'] !== 'string' || !/^C[0-9]{2}$/u.test(subject['corpusId'])) out.push('$.subject.corpusId: expected C followed by two digits');
    else subjectCorpusId = subject['corpusId'];
    if (typeof subject['repository'] !== 'string' || subject['repository'].length === 0) out.push('$.subject.repository: must be a non-empty string');
    else subjectRepo = subject['repository'];
    if (subject['visibility'] !== 'public') out.push('$.subject.visibility: must be public');
    if (typeof subject['commit'] !== 'string' || !HEX40.test(subject['commit'])) out.push('$.subject.commit: must be 40 lower-case hex digits');
    else subjectCommit = subject['commit'];
  }

  const corpusInfo = value['corpus'];
  let manifestSeal: string | undefined;
  if (!isRecord(corpusInfo)) {
    out.push('$.corpus: must be an object');
  } else {
    if (typeof corpusInfo['format'] !== 'string' || corpusInfo['format'].length === 0) out.push('$.corpus.format: must be a non-empty string');
    if (!isCount(corpusInfo['version']) || corpusInfo['version'] < 1) out.push('$.corpus.version: must be a positive integer');
    if (typeof corpusInfo['sealSha256'] !== 'string' || !HEX64.test(corpusInfo['sealSha256'])) out.push('$.corpus.sealSha256: must be 64 lower-case hex digits');
    else manifestSeal = corpusInfo['sealSha256'];
  }

  const policy = value['policy'];
  if (!isRecord(policy)) {
    out.push('$.policy: must be an object');
  } else {
    if (typeof policy['path'] !== 'string' || policy['path'].length === 0) out.push('$.policy.path: must be a non-empty string');
    if (typeof policy['policyId'] !== 'string' || policy['policyId'].length === 0) out.push('$.policy.policyId: must be a non-empty string');
    if (typeof policy['policyVersion'] !== 'string' || policy['policyVersion'].length === 0) out.push('$.policy.policyVersion: must be a non-empty string');
    if (typeof policy['sha256'] !== 'string' || !HEX64.test(policy['sha256'])) out.push('$.policy.sha256: must be 64 lower-case hex digits');
    const dc = policy['detectorCounts'];
    if (!isRecord(dc) || !isCount(dc['policy']) || !isCount(dc['scope']) || !isCount(dc['configuration']) || !isCount(dc['total'])) {
      out.push('$.policy.detectorCounts: policy, scope, configuration and total must be non-negative integers');
    } else if (dc['policy'] === 0 || dc['scope'] === 0 || dc['configuration'] === 0) {
      out.push('$.policy.detectorCounts: policy, scope, and configuration counts must each be positive');
    } else if (dc['total'] !== dc['policy'] + dc['scope'] + dc['configuration']) {
      out.push('$.policy.detectorCounts.total: must equal policy + scope + configuration');
    }
  }

  const counts = value['counts'];
  let secretOmittedCount: number | undefined;
  if (!isRecord(counts)) {
    out.push('$.counts: must be an object');
  } else {
    if (!isCount(counts['filesInCommit'])) out.push('$.counts.filesInCommit: must be a non-negative integer');
    if (!isCount(counts['filesRetained'])) out.push('$.counts.filesRetained: must be a non-negative integer');
    if (!isCount(counts['retainedBytes'])) out.push('$.counts.retainedBytes: must be a non-negative integer');
    if (!isCount(counts['filesOmitted'])) out.push('$.counts.filesOmitted: must be a non-negative integer');
    const byReason = counts['omittedByReason'];
    if (!isRecord(byReason) || !FULL_REACH_OMISSION_REASONS.every((reason) => isCount(byReason[reason]))) {
      out.push(`$.counts.omittedByReason: counts required for ${FULL_REACH_OMISSION_REASONS.join(', ')}`);
    } else {
      const reasonKeys = Object.keys(byReason);
      if (reasonKeys.some((k) => !(FULL_REACH_OMISSION_REASONS as readonly string[]).includes(k))) {
        out.push('$.counts.omittedByReason: contains unknown omission reason');
      }
      const sumOmitted = FULL_REACH_OMISSION_REASONS.reduce((acc, reason) => acc + (byReason[reason] as number), 0);
      secretOmittedCount = byReason['secret-detector-match'] as number;
      if (isCount(counts['filesOmitted']) && sumOmitted !== counts['filesOmitted']) {
        out.push('$.counts.filesOmitted: must equal the sum of omittedByReason');
      }
    }
    if (isCount(counts['filesInCommit']) && isCount(counts['filesRetained']) && isCount(counts['filesOmitted'])
      && counts['filesInCommit'] !== counts['filesRetained'] + counts['filesOmitted']) {
      out.push('$.counts.filesInCommit: must equal filesRetained + filesOmitted');
    }
  }

  const digests = value['omittedSecretPathDigests'];
  if (!Array.isArray(digests) || !digests.every((item) => typeof item === 'string' && HEX64.test(item))) {
    out.push('$.omittedSecretPathDigests: must be a list of 64-character lower-case hex digests');
  } else {
    if (secretOmittedCount !== undefined && digests.length !== secretOmittedCount) {
      out.push('$.omittedSecretPathDigests: length must match counts.omittedByReason["secret-detector-match"]');
    }
    for (let i = 1; i < digests.length; i += 1) {
      if (compareCodeUnits(digests[i - 1] as string, digests[i] as string) > 0) {
        out.push('$.omittedSecretPathDigests: must be sorted in ascending code-unit order');
        break;
      }
    }
  }

  if (typeof value['treeDigest'] !== 'string' || !HEX64.test(value['treeDigest'])) {
    out.push('$.treeDigest: must be 64 lower-case hex digits');
  }

  if (corpus !== undefined && subjectRepo !== undefined && subjectCommit !== undefined) {
    const check = checkPublicCorpusSubject(corpus, subjectRepo, subjectCommit);
    if (!check.ok) {
      out.push(`$.subject: ${check.why}`);
    } else {
      if (subjectCorpusId !== undefined && check.match.entry.id !== subjectCorpusId) {
        out.push(`$.subject.corpusId: expected ${check.match.entry.id}, got ${subjectCorpusId}`);
      }
      if (manifestSeal !== undefined && check.match.corpus.sealSha256 !== manifestSeal) {
        out.push('$.corpus.sealSha256: does not match the supplied corpus seal');
      }
    }
  }

  return out;
}

// ---- Published benchmark results per-arm validation & partitioning ----

export interface PublishedArmResult {
  readonly arm: Opponent;
  readonly subject: { readonly repository: string; readonly commit: string };
  readonly protocolSha256: string;
  readonly run: string;
  readonly verdict: BenchmarkVerdictV4;
  /** Required when `arm === 'full-reach'`; must be absent or null for any other arm. */
  readonly fullReachManifest?: FullReachManifest | null;
}

export interface PublishedBenchmarkResults {
  readonly format: typeof PUBLISHED_BENCHMARK_RESULTS_FORMAT;
  readonly protocolSha256: string;
  readonly byArm: Readonly<Partial<Record<Opponent, readonly PublishedArmResult[]>>>;
}

export interface PublishValidationOptions {
  readonly corpus?: Corpus;
  readonly protocolSha256?: string;
}

const isPlainOpponent = (value: unknown): value is Opponent =>
  typeof value === 'string' && (PLAIN_OPPONENT_ARMS as readonly string[]).includes(value);

const TERM_OUTCOMES: readonly TermOutcome[] = Object.freeze(['pass', 'loss', 'unresolved', 'unknown']);
const OPPONENT_DIMENSIONS: ReadonlySet<Dimension> = new Set(['truth', 'cost']);
const isDimension = (value: unknown): value is Dimension =>
  typeof value === 'string' && (DIMENSIONS as readonly string[]).includes(value);
const isTermOutcome = (value: unknown): value is TermOutcome =>
  typeof value === 'string' && (TERM_OUTCOMES as readonly string[]).includes(value);

function validateDimensionList(value: unknown, at: string, out: string[]): Dimension[] | undefined {
  if (!Array.isArray(value) || !value.every(isDimension)) {
    out.push(`${at}: must be an array of valid dimensions (${DIMENSIONS.join(', ')})`);
    return undefined;
  }
  if (new Set(value).size !== value.length) {
    out.push(`${at}: must not contain duplicate dimensions`);
    return undefined;
  }
  return value;
}

function sameDimensionSet(actual: readonly Dimension[], expected: readonly Dimension[]): boolean {
  return actual.length === expected.length && expected.every((dim) => actual.includes(dim));
}

function validateVerdictV4(
  verdict: unknown,
  armKey: Opponent,
  protocolSha256: unknown,
  run: unknown,
  subject: unknown,
  at: string,
  out: string[],
): void {
  if (!isRecord(verdict)) {
    out.push(`${at}: must be a BenchmarkVerdictV4 object`);
    return;
  }
  if (verdict['format'] !== BENCHMARK_VERDICT_FORMAT_V4) {
    out.push(`${at}.format: expected ${BENCHMARK_VERDICT_FORMAT_V4}`);
  }
  if (verdict['opponent'] !== armKey) {
    out.push(`${at}.opponent: expected ${armKey}, got ${String(verdict['opponent'])}; results must not conflate arms`);
  }
  if (verdict['protocolSha256'] !== protocolSha256) {
    out.push(`${at}.protocolSha256: must match document protocolSha256`);
  }
  if (typeof run === 'string' && verdict['run'] !== run) {
    out.push(`${at}.run: must match entry run`);
  }
  if (isRecord(subject) && (!isRecord(verdict['subject'])
    || verdict['subject']['repository'] !== subject['repository']
    || verdict['subject']['commit'] !== subject['commit'])) {
    out.push(`${at}.subject: must match entry subject`);
  }
  const verdictOutcome = verdict['verdict'];
  const validVerdictOutcome = ['win', 'loss', 'unresolved'].includes(verdictOutcome as string);
  if (!validVerdictOutcome) {
    out.push(`${at}.verdict: must be win, loss, or unresolved`);
  }
  if (!isRecord(verdict['reported'])) {
    out.push(`${at}.reported: must be an object`);
  }

  const lost = validateDimensionList(verdict['lost'], `${at}.lost`, out);
  const open = validateDimensionList(verdict['open'], `${at}.open`, out);

  const terms = verdict['terms'];
  if (!isRecord(terms)) {
    out.push(`${at}.terms: must be an object covering all five dimensions`);
    return;
  }
  const termKeys = Object.keys(terms);
  const unexpectedKeys = termKeys.filter((key) => !isDimension(key));
  if (unexpectedKeys.length > 0) {
    out.push(`${at}.terms: unexpected dimension(s): ${unexpectedKeys.sort().join(', ')}`);
  }

  const outcomes = new Map<Dimension, TermOutcome>();
  let allTermsValid = unexpectedKeys.length === 0;
  for (const dimension of DIMENSIONS) {
    const term = terms[dimension];
    if (!isRecord(term)) {
      out.push(`${at}.terms.${dimension}: missing or not an object`);
      allTermsValid = false;
      continue;
    }
    if (!isTermOutcome(term['outcome'])) {
      out.push(`${at}.terms.${dimension}.outcome: must be one of ${TERM_OUTCOMES.join(', ')}`);
      allTermsValid = false;
    } else {
      outcomes.set(dimension, term['outcome']);
    }
    if (typeof term['why'] !== 'string' || term['why'].length === 0) {
      out.push(`${at}.terms.${dimension}.why: must be a non-empty string`);
      allTermsValid = false;
    }
    const expectedAgainst = OPPONENT_DIMENSIONS.has(dimension) ? armKey : 'source-reader';
    if (term['against'] !== expectedAgainst) {
      out.push(`${at}.terms.${dimension}.against: expected ${expectedAgainst}, got ${String(term['against'])}; terms must not conflate arms`);
      allTermsValid = false;
    }
  }

  if (allTermsValid) {
    const expectedLost = DIMENSIONS.filter((dimension) => outcomes.get(dimension) === 'loss');
    const expectedOpen = DIMENSIONS.filter((dimension) => {
      const outcome = outcomes.get(dimension);
      return outcome === 'unresolved' || outcome === 'unknown';
    });
    if (lost !== undefined && !sameDimensionSet(lost, expectedLost)) {
      out.push(`${at}.lost: must match dimensions with outcome loss (${expectedLost.join(', ') || 'none'})`);
    }
    if (open !== undefined && !sameDimensionSet(open, expectedOpen)) {
      out.push(`${at}.open: must match dimensions with outcome unresolved or unknown (${expectedOpen.join(', ') || 'none'})`);
    }
    const expectedVerdict = expectedLost.length > 0 ? 'loss' : expectedOpen.length > 0 ? 'unresolved' : 'win';
    if (validVerdictOutcome && verdictOutcome !== expectedVerdict) {
      out.push(`${at}.verdict: expected ${expectedVerdict} from terms, got ${String(verdictOutcome)}`);
    }
  }
}

/** Validate a published benchmark results document. Strictly requires an explicit arm identifier on every
 * result, rejects missing/unknown/mixed arms, enforces verdict-arm consistency, and requires a verified
 * public-corpus full-reach manifest for every `full-reach` result. */
export function publishedResultsRefusals(value: unknown, options: PublishValidationOptions = {}): string[] {
  if (!isRecord(value)) return ['$: published results must be a JSON object'];
  const out: string[] = [];
  if (value['format'] !== PUBLISHED_BENCHMARK_RESULTS_FORMAT) {
    out.push(`$.format: expected ${PUBLISHED_BENCHMARK_RESULTS_FORMAT}`);
  }
  const protocolSha256 = value['protocolSha256'];
  if (typeof protocolSha256 !== 'string' || !HEX64.test(protocolSha256)) {
    out.push('$.protocolSha256: must be 64 lower-case hex digits');
  } else if (options.protocolSha256 !== undefined && protocolSha256 !== options.protocolSha256) {
    out.push('$.protocolSha256: does not match the expected protocol digest');
  }

  const byArm = value['byArm'];
  if (!isRecord(byArm)) {
    out.push('$.byArm: must be an object mapping explicit arm names to result lists');
    return out;
  }
  const armKeys = Object.keys(byArm);
  if (armKeys.length === 0) {
    out.push('$.byArm: must contain at least one arm');
    return out;
  }

  for (const armKey of armKeys) {
    if (!isPlainOpponent(armKey)) {
      out.push(`$.byArm.${armKey}: unknown or unsupported opponent arm (expected one of ${PLAIN_OPPONENT_ARMS.join(', ')})`);
      continue;
    }
    const list = byArm[armKey];
    if (!Array.isArray(list) || list.length === 0) {
      out.push(`$.byArm.${armKey}: must be a non-empty list of results`);
      continue;
    }
    const seen = new Set<string>();
    list.forEach((entry, index) => {
      const at = `$.byArm.${armKey}[${index}]`;
      if (!isRecord(entry)) {
        out.push(`${at}: must be an object`);
        return;
      }
      if (!isPlainOpponent(entry['arm'])) {
        out.push(`${at}.arm: explicit opponent arm required (${PLAIN_OPPONENT_ARMS.join(', ')})`);
      } else if (entry['arm'] !== armKey) {
        out.push(`${at}.arm: mixed arm (${entry['arm']} placed under ${armKey}); equal-reach and full-reach results must never be mixed`);
      }

      if (typeof entry['protocolSha256'] !== 'string' || entry['protocolSha256'] !== protocolSha256) {
        out.push(`${at}.protocolSha256: must match document protocolSha256`);
      }
      const subject = entry['subject'];
      if (!isRecord(subject) || typeof subject['repository'] !== 'string' || subject['repository'].length === 0
        || typeof subject['commit'] !== 'string' || !HEX40.test(subject['commit'])) {
        out.push(`${at}.subject: must name a repository and 40-hex commit`);
      }
      const run = entry['run'];
      if (typeof run !== 'string' || run.length === 0) {
        out.push(`${at}.run: must be a non-empty run id`);
      }

      validateVerdictV4(entry['verdict'], armKey, protocolSha256, run, subject, `${at}.verdict`, out);

      if (isRecord(subject) && typeof subject['repository'] === 'string' && typeof subject['commit'] === 'string' && typeof run === 'string') {
        const key = `${armKey}\0${subject['repository']}\0${subject['commit']}\0${run}`;
        if (seen.has(key)) out.push(`${at}: duplicate result for ${armKey} ${subject['repository']}@${subject['commit']} run ${run}`);
        else seen.add(key);
      }

      const manifest = entry['fullReachManifest'];
      if (armKey === FULL_REACH_ARM) {
        if (manifest === undefined || manifest === null) {
          out.push(`${at}.fullReachManifest: required for full-reach arm results`);
        } else {
          for (const problem of fullReachManifestRefusals(manifest, options.corpus)) {
            out.push(`${at}.fullReachManifest (${problem})`);
          }
          if (isRecord(manifest) && isRecord(manifest['subject']) && isRecord(subject)) {
            if (manifest['subject']['repository'] !== subject['repository'] || manifest['subject']['commit'] !== subject['commit']) {
              out.push(`${at}.fullReachManifest.subject: must match entry subject`);
            }
          }
        }
      } else if (manifest !== undefined && manifest !== null) {
        out.push(`${at}.fullReachManifest: must not be attached to non-full-reach arm ${armKey}`);
      }
    });
  }

  return out;
}

export type PublishByArmResult =
  | { readonly ok: true; readonly published: PublishedBenchmarkResults }
  | { readonly ok: false; readonly refusals: readonly string[] };

/** Partition published benchmark results strictly by arm (`byArm`), refusing missing, unknown,
 * mismatched, or mixed-arm entries. */
export function publishResultsByArm(
  entries: readonly PublishedArmResult[],
  options: PublishValidationOptions = {},
): PublishByArmResult {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { ok: false, refusals: ['at least one arm result is required to publish'] };
  }
  const refusals: string[] = [];
  const protocolSha256 = options.protocolSha256 ?? entries[0]?.protocolSha256;
  if (typeof protocolSha256 !== 'string' || !HEX64.test(protocolSha256)) {
    return { ok: false, refusals: ['a valid 64-hex protocolSha256 is required'] };
  }

  const buckets = new Map<Opponent, PublishedArmResult[]>();
  entries.forEach((entry, index) => {
    const raw: unknown = entry;
    if (!isRecord(raw) || !isPlainOpponent(raw['arm'])) {
      refusals.push(`entry[${index}].arm: explicit opponent arm required (${PLAIN_OPPONENT_ARMS.join(', ')})`);
      return;
    }
    const arm = raw['arm'];
    const bucket = buckets.get(arm) ?? [];
    bucket.push(entry);
    buckets.set(arm, bucket);
  });
  if (refusals.length > 0) return { ok: false, refusals };

  const byArm: Partial<Record<Opponent, readonly PublishedArmResult[]>> = {};
  for (const arm of PLAIN_OPPONENT_ARMS) {
    const bucket = buckets.get(arm);
    if (bucket !== undefined && bucket.length > 0) byArm[arm] = bucket;
  }
  const candidate: PublishedBenchmarkResults = {
    format: PUBLISHED_BENCHMARK_RESULTS_FORMAT,
    protocolSha256,
    byArm,
  };
  const problems = publishedResultsRefusals(candidate, { ...options, protocolSha256 });
  return problems.length === 0 ? { ok: true, published: candidate } : { ok: false, refusals: problems };
}
