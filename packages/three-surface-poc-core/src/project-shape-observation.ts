// Project-shape observation — phase A over one exact Git revision
// (PWB-REQ-001, task 2.2).
//
// This is the deterministic, injectable observer: given a Git runner it
// resolves the requested revision to an exact commit, takes the tree
// listing, derives the revision-bound source manifest (`project-shape-
// manifest.ts`) and reads ONLY the phase A seeds that manifest asks for —
// the profile's root index and its declared pillar README indexes — each one
// admitted by `admitPhaseARead` against the tree before any byte moves.
// Every read is ledgered; nothing else is opened. The observer stamps the
// result with the adopted registry entry's observer identity and versions,
// the injected capture instant (it never reads a clock), and the
// revision's committer instant as the source-claimed instant the spec
// requires to stay distinct from capture time.
//
// It must be invoked only through `observeProjectShape`'s gate
// (`project-shape-observer.ts`): a non-admitting body-read authority
// evaluation never reaches this module. `project-shape-observation.test.ts`
// proves that composition calls the Git runner zero times.
//
// The constants below are hard-coded copies of the act-bound registry
// entry; the test proves them byte-equal so that a missing or altered
// registry cannot change what the observer claims about itself.

import { createGitRunner } from './git-runner.js';
import type { UnknownReason } from '@syzygy/cap1-core';
import { decodeUtf8, deepFreeze, sha256 } from '@syzygy/support';

import type { AuthorityKind, AuthorityState, BodyReadAuthorityEvaluation } from './body-read-authority.js';
import { OBJECT_ID, REGULAR_BLOB_MODES, phaseAReadPolicy, readBoundedBlob, type BlobScreen, type PhaseARefusalReason } from './git-object-reader.js';
import { createResourceLedger, type ParsePassCharge, type ResourceLedger } from './resource-ledger.js';
import { type GitTreeEntry, type GitTreeIndex, indexGitTree, parseGitLsTree, posixBasename, posixDirname } from './git-tree.js';
import type { GitRunner, PwbResourceLimits, ResourceLimitBreach } from './pwb-types.js';
import type { TransientBodies } from './transient-bodies.js';
import {
  PWB_DISCOVERY_VERSION,
  PWB_ROOT_INDEX_PATH,
  canonicalJson,
  declaredPillarRoots,
  deriveProjectShapeManifest,
  manifestIdentity,
  manifestProfileError,
  type ManifestSource,
  type ProjectShapeSourceManifest,
  type SeedRead,
} from './project-shape-manifest.js';
import { BUILT_IN_PROJECT_SHAPE_PROFILE, type ProjectShapeProfile } from './project-shape-profile.js';

// ---------------------------------------------------------------------
// Registry-bound identities and limits (copies; proven byte-equal in test).

export const PWB_OBSERVER_IDENTITY = {
  observerId: 'polaris-butlers-project-shape',
  observerVersion: '1.2.0-candidate.1',
  discoveryVersion: PWB_DISCOVERY_VERSION,
  implementationId: 'three-surface-poc-core/project-shape-observer',
  implementationVersion: '1.0.0',
} as const;

// The one consented content class (consent record line "Observation
// content class").
export const PWB_CONTENT_CLASS = 'declared-project-shape-text';

// The registry envelope's values; its shape, `PwbResourceLimits`, lives in
// `pwb-types.ts`.
export const PWB_RESOURCE_LIMITS: PwbResourceLimits = {
  maxSources: 512,
  maxBytesPerSource: 1048576,
  maxTotalBytes: 16777216,
  maxIndexDepth: 4,
  maxParsePassesPerSource: 16,
  maxHumanResponseBytes: 2097152,
  maxMachineResponseBytes: 16777216,
};

export const PWB_FAILURE_STATES = {
  gitCaptureFailed: { degradationState: 'Observer failed', unknownReason: 'source-uncaptured-or-unreachable' },
  sourceMissingOrUnreadable: { degradationState: 'Source unreachable', unknownReason: 'source-uncaptured-or-unreachable' },
  someSourcesUncapturedOrOverLimit: { degradationState: 'Partial snapshot', unknownReason: 'source-uncaptured-or-unreachable' },
  secretMatchedOrUnclassifiable: { degradationState: 'Excluded content', unknownReason: 'excluded-content' },
  consentWithdrawn: { degradationState: 'Consent withdrawn', unknownReason: 'unconsented-source-or-provider' },
} as const satisfies Readonly<Record<string, { readonly degradationState: string; readonly unknownReason: UnknownReason }>>;
export type PwbFailureState = keyof typeof PWB_FAILURE_STATES;

// ---------------------------------------------------------------------
// Git access.

// The production `GitRunner` (`pwb-types.ts`): one git command against the
// configured repository's object database, raw stdout bytes.
export function gitRunnerFor(repoRoot: string): GitRunner {
  const runGit = createGitRunner({
    prefix: ['--no-optional-locks', '-C', repoRoot],
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return (args) => new Uint8Array(runGit(args));
}

// ---------------------------------------------------------------------
// Phase A read admission — the allowlist, applied before any read. Its
// refusal vocabulary, `PHASE_A_REFUSAL_REASONS`, is derived from the one
// refusal set in `git-object-reader.ts`.

type PhaseAAdmission =
  | { readonly kind: 'admitted'; readonly entry: GitTreeEntry }
  | { readonly kind: 'refused'; readonly reason: PhaseARefusalReason };

function isPhaseASeedPath(path: string, declaredRoots: ReadonlySet<string>, rootIndexPath: string): boolean {
  if (path === rootIndexPath) return true;
  if (posixBasename(path) !== 'README.md') return false;
  return declaredRoots.has(posixDirname(path));
}

// A seed may be read only when it is the profile's root index or a declared
// pillar index — the `README.md` at a home the already-read root index
// declares for exactly one pillar (the registry's "its declared pillar
// README indexes"; `declaredPillarRoots` is the one derivation, shared with
// the manifest's Rule 2) — the tree lists exactly that object id at that
// path, and the entry is a regular blob — never a symlink (120000) or a
// submodule. Before the root index is read nothing but the root index is
// admissible, and a directory merely named for a pillar declares nothing:
// Butlers keeps Spec and Spine at `openspec/`, and the earlier name-based
// rule refused that index as `not-a-phase-a-seed-path` (syzygy-1z3.29).
export function admitPhaseARead(
  tree: GitTreeIndex,
  seed: { readonly path: string; readonly objectId: string },
  declaredRoots: ReadonlySet<string>,
  rootIndexPath: string = PWB_ROOT_INDEX_PATH,
): PhaseAAdmission {
  if (!isPhaseASeedPath(seed.path, declaredRoots, rootIndexPath)) return { kind: 'refused', reason: 'not-a-phase-a-seed-path' };
  const entry = tree.entryAt(seed.path);
  if (entry === undefined) return { kind: 'refused', reason: 'not-in-tree' };
  if (entry.objectId !== seed.objectId) return { kind: 'refused', reason: 'object-id-differs-from-tree' };
  if (entry.type !== 'blob' || !REGULAR_BLOB_MODES.includes(entry.mode)) return { kind: 'refused', reason: 'not-a-regular-blob' };
  return { kind: 'admitted', entry };
}

// ---------------------------------------------------------------------
// Observation record.

const PHASE_A_READ_OUTCOMES = [
  'read',
  'refused',
  'over-limit',
  'git-read-failed',
  'object-id-mismatch',
  'not-utf-8',
  'contains-nul',
  'secret-matched',
  'active-content',
] as const;
type PhaseAReadOutcome = (typeof PHASE_A_READ_OUTCOMES)[number];

interface PhaseAReadRecord {
  readonly path: string;
  readonly objectId: string;
  readonly outcome: PhaseAReadOutcome;
  // Bytes actually taken from Git (0 when nothing was read).
  readonly bytes: number;
  readonly detail?: string;
}

// The stamp every emitted project-shape fact carries (PWB-REQ-001:
// source identity, scope, capture instant, observer identity/version).
export interface EmissionStamp {
  readonly sourceIdentity: string;
  readonly scope: ObservationScope;
  readonly capturedAt: string;
  readonly observerId: string;
  readonly observerVersion: string;
}

export interface ObservationScope {
  readonly repositoryId: string;
  readonly contentClass: typeof PWB_CONTENT_CLASS;
  readonly phase: 'A';
}

export interface StampedSource extends ManifestSource {
  // Registry `git-tree-entry` identity: repository-id + revision +
  // repository-relative path + object id (absent when nothing is there).
  readonly identity: string;
  readonly stamp: EmissionStamp;
}

type AuthorityInputIdentity =
  | { readonly kind: 'valid'; readonly provenance: 'state-1' | 'state-2'; readonly actIdentity: string; readonly artifactDigest: string }
  | { readonly kind: 'invalid'; readonly caseId: string; readonly artifactDigest: string }
  | { readonly kind: 'absent'; readonly what: string; readonly artifactDigest: string | undefined };

export interface DeterministicInputs {
  readonly repositoryId: string;
  readonly revision: string;
  readonly discoveryVersion: string;
  readonly observerId: string;
  readonly observerVersion: string;
  readonly implementationId: string;
  readonly implementationVersion: string;
  readonly manifestDigest: string;
  readonly profileDigest: string;
  readonly resourceLimitsDigest: string;
  readonly authority:
    | { readonly kind: 'not-evaluated' }
    | {
        readonly kind: 'evaluated';
        readonly evaluationId: string;
        readonly consent: AuthorityInputIdentity;
        readonly policy: AuthorityInputIdentity;
        readonly registry: AuthorityInputIdentity;
      };
}

export interface ObservationDegradation {
  readonly failureState: PwbFailureState;
  readonly degradationState: string;
  readonly unknownReason: UnknownReason;
  readonly detail: string;
}

export interface ProjectShapeSourceObservation {
  readonly kind: 'observed';
  readonly observer: typeof PWB_OBSERVER_IDENTITY;
  readonly repositoryId: string;
  readonly requestedRevision: string;
  // The exact commit `requestedRevision` resolved to; every source binds here.
  readonly revision: string;
  readonly capturedAt: string;
  // Git's committer instant of `revision` — claimed by the source, never
  // the capture instant.
  readonly sourceClaimedInstant: { readonly kind: 'git-committer-instant'; readonly instant: string };
  readonly scope: ObservationScope;
  readonly manifest: ProjectShapeSourceManifest;
  readonly manifestIdentity: string;
  readonly sources: readonly StampedSource[];
  readonly reads: readonly PhaseAReadRecord[];
  readonly resourceLimits: PwbResourceLimits;
  readonly limitBreaches: readonly ResourceLimitBreach[];
  readonly degradation: ObservationDegradation | undefined;
  readonly deterministicInputs: DeterministicInputs;
  // sha256 over the canonical JSON of every field above except
  // `capturedAt` (and this digest): same exact inputs, same digest.
  readonly observationDigest: string;
}

export interface ProjectShapeObservationUnknown {
  readonly kind: 'unknown';
  readonly observer: typeof PWB_OBSERVER_IDENTITY;
  readonly repositoryId: string;
  readonly requestedRevision: string;
  readonly capturedAt: string;
  readonly failureState: 'gitCaptureFailed';
  readonly degradationState: string;
  readonly reason: UnknownReason;
  readonly detail: string;
}

export type ProjectShapeObservationResult =
  | ProjectShapeSourceObservation
  | ProjectShapeObservationUnknown
  | { readonly kind: 'invalid-input'; readonly reason: string };

interface ObserveProjectShapeSourcesInput {
  readonly repositoryId: string;
  // Any revision expression; resolved to an exact commit before anything
  // else is read.
  readonly revision: string;
  // The observer's own stamp, supplied by the caller (never a clock read
  // here); an ISO-8601 instant.
  readonly capturedAt: string;
  readonly runGit: GitRunner;
  readonly authority?: BodyReadAuthorityEvaluation;
  // `charge` bills the seed's registry passes to the evaluation ledger.
  // Production: `classifyPhaseASeed` (content-classification.ts), whose
  // `PhaseAClassification` is one form of the reader's `BlobScreen`.
  readonly classifyPhaseA: (text: string, charge: ParsePassCharge) => BlobScreen;
  // The evaluation-wide ledger shared with phase B (registry
  // `resourceLimitSemantics`); a private one over `resourceLimits` otherwise.
  readonly ledger?: ResourceLedger;
  // Where each validated seed body is held for phase B; absent → none is.
  readonly bodies?: TransientBodies;
  readonly discoveryVersion?: string;
  readonly resourceLimits?: PwbResourceLimits;
  readonly profile?: ProjectShapeProfile;
}

// ---------------------------------------------------------------------

export function sourceIdentityOf(repositoryId: string, revision: string, source: ManifestSource): string {
  const object = source.anchor.kind === 'blob' ? `#${source.anchor.objectId}` : source.anchor.kind === 'not-a-blob' ? '#not-a-blob' : '#missing';
  return `${repositoryId}@${revision}:${source.path}${object}`;
}

export function resourceLimitsDigest(limits: PwbResourceLimits): string {
  return `sha256:${sha256(canonicalJson(limits))}`;
}

function authorityIdentity(state: AuthorityState): AuthorityInputIdentity {
  switch (state.kind) {
    case 'valid':
      return { kind: 'valid', provenance: state.provenance, actIdentity: state.actIdentity, artifactDigest: state.artifactDigest };
    case 'invalid':
      return { kind: 'invalid', caseId: state.caseId, artifactDigest: state.artifactDigest };
    case 'absent':
      return { kind: 'absent', what: state.what, artifactDigest: state.artifactDigest };
  }
}

function authorityInputs(evaluation: BodyReadAuthorityEvaluation | undefined): DeterministicInputs['authority'] {
  if (evaluation === undefined) return { kind: 'not-evaluated' };
  const pick = (kind: AuthorityKind): AuthorityInputIdentity => authorityIdentity(evaluation[kind]);
  return { kind: 'evaluated', evaluationId: evaluation.evaluationId, consent: pick('consent'), policy: pick('policy'), registry: pick('registry') };
}

function isIsoInstant(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(text) && !Number.isNaN(Date.parse(text));
}

function gitText(runGit: GitRunner, args: readonly string[]): { readonly kind: 'text'; readonly text: string } | { readonly kind: 'failed'; readonly detail: string } {
  let bytes: Uint8Array;
  try {
    bytes = runGit(args);
  } catch (error) {
    return { kind: 'failed', detail: `git ${args[0] ?? ''} failed: ${error instanceof Error ? error.message : String(error)}` };
  }
  const text = decodeUtf8(bytes);
  return text === undefined ? { kind: 'failed', detail: `git ${args[0] ?? ''} produced non-UTF-8 output` } : { kind: 'text', text };
}

// The phase-A seed reader: every read passes `admitPhaseARead`, then the one
// bounded read (`readBoundedBlob` under the phase-A policy: byte and parse
// budgets, object-id, NUL and UTF-8 validation, the phase-A classifier and
// the link-discovery pass) before its text is returned; the validated root
// index is the only thing that widens the admissible set. It is a separate
// function so the ordering guarantee can be tested directly, seed by seed.
interface PhaseASeedReaderDeps {
  readonly tree: GitTreeIndex;
  readonly profile?: ProjectShapeProfile;
  // The observer's own envelope: the per-source byte limit a seed is held
  // to. It is the ledger's envelope only when the caller built the ledger
  // over the same limits.
  readonly limits: PwbResourceLimits;
  readonly ledger: ResourceLedger;
  readonly reads: PhaseAReadRecord[];
  readonly runGit: GitRunner;
  readonly objectFormat: 'sha1' | 'sha256';
  readonly classifyPhaseA: (text: string, charge: ParsePassCharge) => BlobScreen;
  // Where a validated seed body is held for phase B; absent → nowhere.
  readonly bodies?: TransientBodies;
}

export function createPhaseASeedReader(deps: PhaseASeedReaderDeps): (seed: { readonly path: string; readonly objectId: string }) => SeedRead {
  const { tree, limits, ledger, reads, objectFormat, profile = BUILT_IN_PROJECT_SHAPE_PROFILE } = deps;
  const policy = phaseAReadPolicy(deps.classifyPhaseA);
  // The pillar homes the root index declares, filled once its body has
  // passed validation; until then only the root index itself is admissible.
  const declaredRoots = new Set<string>();
  const readSeed = (seed: { readonly path: string; readonly objectId: string }): SeedRead => {
    const { path, objectId } = seed;
    const admission = admitPhaseARead(tree, seed, declaredRoots, profile.rootIndex);
    if (admission.kind === 'refused') {
      reads.push({ path, objectId, outcome: 'refused', bytes: 0, detail: admission.reason });
      return { kind: 'unavailable', reason: `phase A read refused: ${admission.reason}` };
    }
    const result = readBoundedBlob({ runGit: deps.runGit, ledger, limits, path, objectFormat }, admission.entry, policy);
    switch (result.kind) {
      case 'over-limit':
        reads.push({ path, objectId, outcome: 'over-limit', bytes: result.taken?.bytes ?? 0, detail: result.limit });
        return { kind: 'unavailable', reason: `resource limit ${result.limit}` };
      case 'git-read-failed':
        reads.push({ path, objectId, outcome: 'git-read-failed', bytes: 0, detail: result.detail });
        return { kind: 'unavailable', reason: `git cat-file failed: ${result.detail}` };
      case 'object-id-mismatch':
        reads.push({ path, objectId, outcome: 'object-id-mismatch', bytes: result.taken.bytes });
        return { kind: 'unavailable', reason: 'object id mismatch: bytes are not the tree-named object' };
      case 'contains-nul':
        reads.push({ path, objectId, outcome: 'contains-nul', bytes: result.taken.bytes });
        return { kind: 'unavailable', reason: 'seed contains NUL' };
      case 'not-utf-8':
        reads.push({ path, objectId, outcome: 'not-utf-8', bytes: result.taken.bytes });
        return { kind: 'unavailable', reason: 'seed is not valid UTF-8' };
      case 'excluded':
        reads.push({ path, objectId, outcome: result.reason, bytes: result.taken.bytes, detail: result.detail });
        return { kind: 'unavailable', reason: `phase A source excluded: ${result.reason}` };
      case 'bytes':
        break;
    }
    const { bytes, text } = result;
    reads.push({ path, objectId, outcome: 'read', bytes: bytes.byteLength });
    // The validated root index names the pillar homes phase A may read
    // next. This derivation belongs to the link-discovery pass the policy
    // charged; return its result so Rule 1 does not traverse the body again.
    // Only an unambiguous home admits its index.
    const pillarRoots = path === profile.rootIndex ? declaredPillarRoots(text, profile) : undefined;
    if (pillarRoots !== undefined) {
      for (const declared of pillarRoots.values()) {
        if (!declared.ambiguous) declaredRoots.add(declared.root);
      }
    }
    // The validated body is held for the phase-B reader: the same (path,
    // object id) body is taken from Git once and traversed by no repeated
    // validation pass.
    deps.bodies?.remember(path, objectId, { bytes, text });
    return { kind: 'text', text, ...(pillarRoots === undefined ? {} : { pillarRoots }) };
  };
  return readSeed;
}

export function observeProjectShapeSources(input: ObserveProjectShapeSourcesInput): ProjectShapeObservationResult {
  return observePhaseA(input).result;
}

// The observation plus the exact tree it listed, for the composed pipeline:
// phase B reads against this same index, so one evaluation lists the tree
// once (syzygy-bpyt.6.5). `tree` is present whenever the listing parsed,
// and is never part of the observation record or its digest.
export interface PhaseAObservation {
  readonly result: ProjectShapeObservationResult;
  readonly tree?: GitTreeIndex;
}

export function observePhaseA(input: ObserveProjectShapeSourcesInput): PhaseAObservation {
  const listed: { tree?: GitTreeIndex } = {};
  const result = observeListed(input, listed);
  return listed.tree === undefined ? { result } : { result, tree: listed.tree };
}

function observeListed(input: ObserveProjectShapeSourcesInput, listed: { tree?: GitTreeIndex }): ProjectShapeObservationResult {
  if (input.repositoryId.trim() === '') return { kind: 'invalid-input', reason: 'repositoryId is empty' };
  if (input.revision.trim() === '' || input.revision.startsWith('-')) {
    return { kind: 'invalid-input', reason: 'revision is empty or option-shaped' };
  }
  if (!isIsoInstant(input.capturedAt)) return { kind: 'invalid-input', reason: 'capturedAt is not an ISO-8601 instant' };
  const limits = input.resourceLimits ?? PWB_RESOURCE_LIMITS;
  const profile = input.profile ?? BUILT_IN_PROJECT_SHAPE_PROFILE;
  const invalidProfile = manifestProfileError(profile);
  if (invalidProfile !== undefined) return invalidProfile;
  const base = { observer: PWB_OBSERVER_IDENTITY, repositoryId: input.repositoryId, requestedRevision: input.revision, capturedAt: input.capturedAt };
  const captureFailed = (detail: string): ProjectShapeObservationUnknown => ({
    kind: 'unknown',
    ...base,
    failureState: 'gitCaptureFailed',
    degradationState: PWB_FAILURE_STATES.gitCaptureFailed.degradationState,
    reason: PWB_FAILURE_STATES.gitCaptureFailed.unknownReason,
    detail,
  });

  // 1. Exact commit.
  const resolved = gitText(input.runGit, ['rev-parse', '--verify', `${input.revision}^{commit}`]);
  if (resolved.kind === 'failed') return captureFailed(resolved.detail);
  const revision = resolved.text.trim();
  if (!OBJECT_ID.test(revision)) return captureFailed(`rev-parse produced no object id for ${input.revision}`);
  const objectFormat = revision.length === 64 ? 'sha256' : 'sha1';

  // 2. Source-claimed instant: the committer date, Git metadata only.
  const committed = gitText(input.runGit, ['show', '-s', '--format=%cI', revision]);
  if (committed.kind === 'failed') return captureFailed(committed.detail);
  const sourceClaimedInstant = committed.text.trim();
  if (!isIsoInstant(sourceClaimedInstant)) return captureFailed(`committer instant of ${revision} is not an ISO-8601 instant`);

  // 3. Tree metadata (never working tree).
  const listing = gitText(input.runGit, ['ls-tree', '-r', '-z', '-l', revision]);
  if (listing.kind === 'failed') return captureFailed(listing.detail);
  const parsed = parseGitLsTree(listing.text);
  if (parsed.kind === 'malformed') return captureFailed(`ls-tree record is malformed: ${parsed.record}`);
  const tree = indexGitTree(parsed.entries);
  listed.tree = tree;

  // 4. Phase A: manifest derivation with admitted, ledgered seed reads.
  const reads: PhaseAReadRecord[] = [];
  const ledger = input.ledger ?? createResourceLedger(limits);
  const readSeed = createPhaseASeedReader({
    tree,
    profile,
    limits,
    ledger,
    reads,
    runGit: input.runGit,
    objectFormat,
    classifyPhaseA: input.classifyPhaseA,
    ...(input.bodies === undefined ? {} : { bodies: input.bodies }),
  });
  const derived = deriveProjectShapeManifest({
    profile,
    repositoryId: input.repositoryId,
    revision,
    ...(input.discoveryVersion === undefined ? {} : { discoveryVersion: input.discoveryVersion }),
    tree: parsed.entries,
    readSeed,
  });
  if (derived.kind === 'invalid-input') return { kind: 'invalid-input', reason: derived.reason };
  const manifest = derived.manifest;

  // Declared unconditionally, not only on breach, so the ledger's summary
  // can report maxSources' true usage against the same population this
  // breach check below compares against the limit — never the smaller
  // count of sources this ledger separately charges a parse pass to (some
  // manifest sources, e.g. a path-only `baseline-spec-tree` entry, are
  // never traversed).
  ledger.declareSourcePopulation(manifest.sources.length);

  if (manifest.indexDepth > limits.maxIndexDepth) {
    ledger.recordBreach({ limit: 'maxIndexDepth', declared: limits.maxIndexDepth, observed: manifest.indexDepth });
  }
  if (manifest.sources.length > limits.maxSources) {
    ledger.recordBreach({ limit: 'maxSources', declared: limits.maxSources, observed: manifest.sources.length });
  }

  // 5. Stamps.
  const scope: ObservationScope = { repositoryId: input.repositoryId, contentClass: PWB_CONTENT_CLASS, phase: 'A' };
  const sources: StampedSource[] = manifest.sources.map((source) => {
    const identity = sourceIdentityOf(input.repositoryId, revision, source);
    return {
      ...source,
      identity,
      stamp: {
        sourceIdentity: identity,
        scope,
        capturedAt: input.capturedAt,
        observerId: PWB_OBSERVER_IDENTITY.observerId,
        observerVersion: PWB_OBSERVER_IDENTITY.observerVersion,
      },
    };
  });

  // 6. Degradation, from the registry's failure states.
  let degradation: ObservationDegradation | undefined;
  const classifiedExclusion = reads.find((read) => read.outcome === 'secret-matched' || read.outcome === 'active-content');
  if (classifiedExclusion !== undefined) {
    const state = PWB_FAILURE_STATES.secretMatchedOrUnclassifiable;
    degradation = {
      failureState: 'secretMatchedOrUnclassifiable',
      degradationState: state.degradationState,
      unknownReason: state.unknownReason,
      detail: `${classifiedExclusion.path} ${classifiedExclusion.outcome}`,
    };
  } else if (manifest.rootIndex.state !== 'read') {
    const state = PWB_FAILURE_STATES.sourceMissingOrUnreadable;
    degradation = {
      failureState: 'sourceMissingOrUnreadable',
      degradationState: state.degradationState,
      unknownReason: state.unknownReason,
      detail: `root index ${manifest.rootIndex.path} is ${manifest.rootIndex.state}`,
    };
  } else {
    const partial = [
      ...manifest.pillars.filter((pillar) => pillar.state === 'unknown').map((pillar) => `pillar ${pillar.key} ${pillar.state}`),
      ...ledger.breaches.map((breach) => `limit ${breach.limit} breached`),
      ...reads.filter((read) => read.outcome !== 'read').map((read) => `${read.path} ${read.outcome}`),
      ...manifest.sources.filter((source) => source.anchor.kind !== 'blob').map((source) => `${source.path} ${source.anchor.kind}`),
    ];
    if (partial.length > 0) {
      const state = PWB_FAILURE_STATES.someSourcesUncapturedOrOverLimit;
      degradation = {
        failureState: 'someSourcesUncapturedOrOverLimit',
        degradationState: state.degradationState,
        unknownReason: state.unknownReason,
        detail: partial.join('; '),
      };
    }
  }

  const deterministicInputs: DeterministicInputs = {
    repositoryId: input.repositoryId,
    revision,
    discoveryVersion: manifest.discoveryVersion,
    observerId: PWB_OBSERVER_IDENTITY.observerId,
    observerVersion: PWB_OBSERVER_IDENTITY.observerVersion,
    implementationId: PWB_OBSERVER_IDENTITY.implementationId,
    implementationVersion: PWB_OBSERVER_IDENTITY.implementationVersion,
    manifestDigest: manifest.digest,
    profileDigest: `sha256:${sha256(canonicalJson(profile))}`,
    resourceLimitsDigest: resourceLimitsDigest(limits),
    authority: authorityInputs(input.authority),
  };

  const body: Omit<ProjectShapeSourceObservation, 'observationDigest'> = {
    kind: 'observed',
    ...base,
    revision,
    sourceClaimedInstant: { kind: 'git-committer-instant', instant: sourceClaimedInstant },
    scope,
    manifest,
    manifestIdentity: manifestIdentity(manifest),
    sources,
    reads,
    resourceLimits: limits,
    // A phase-A snapshot; the ledger keeps counting through phase B.
    limitBreaches: [...ledger.breaches],
    degradation,
    deterministicInputs,
  };
  const { capturedAt: _capturedAt, ...stable } = body;
  const observationDigest = `sha256:${sha256(canonicalJson(stripCaptureInstant(stable)))}`;
  return deepFreeze({ ...body, observationDigest });
}

// The capture instant appears once at the top level and once per source
// stamp; the observation digest excludes both so that the same exact
// inputs yield the same digest at any capture time.
function stripCaptureInstant(stable: Omit<ProjectShapeSourceObservation, 'observationDigest' | 'capturedAt'>): unknown {
  return {
    ...stable,
    sources: stable.sources.map((source) => {
      const { capturedAt: _ignored, ...stamp } = source.stamp;
      return { ...source, stamp };
    }),
  };
}
