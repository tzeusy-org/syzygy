import { existsSync, readdirSync, unlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { buildDependencyIndex, hasUnresolvedDependency, isBlocked, isClosed } from '../core/graph.js';
import { renderTrajectoryHtml } from '../core/render.js';
import { toSiteContract } from '../core/site-contract.js';
import {
  compareText,
  dependencyCoverageState,
  formatScreeningReason,
  isOpenWork,
  isTrackerUnavailable,
  type EditorialOverlay,
  type TrajectorySnapshot,
} from '../core/types.js';
import { validateSnapshot } from '../core/validate.js';
import { benchmarkRepo, benchmarkSynthetic, formatBenchmarkMarkdown, type BenchmarkRow } from './benchmark.js';
import { buildSnapshot, type BuildSnapshotOptions, type TrackerMode } from './build.js';
import { inspectGitHead } from './collect-git.js';
import { matchesSnapshotDigest } from './digest.js';
import { exportProfile02 } from './export-v02.js';
import {
  assertOutsideAnyGitRepo,
  computeProjectId,
  defaultOutputDir,
  resolvePathFailClosed,
  sameProjectIdentity,
  trajectoryStateRoot,
} from './paths.js';
import { createScreener, sanitizeDiagnostic, screenImportedSnapshot } from './screen.js';
import {
  acquireDirLocks,
  assertDirIdentity,
  generateSessionToken,
  inspectPublicationState,
  isAllowedBindHost,
  isReservedTrajectoryFilename,
  PublicationRecoveryError,
  publishBatchAcrossDirs,
  publishFilesAtomically,
  readRegularFileBounded,
  serializePublicationMarker,
  sha256Utf8,
  startLocalServer,
  sweepDeadPidArtifacts,
  TRAJECTORY_PUBLICATION_MARKER,
  withDirLock,
  writePublicationMarker,
  type BaselineFileCheck,
  type DirIdentity,
  type PublicationGroup,
  type PublicationMarker,
  type PublicationStateInspection,
} from './serve.js';

export { buildSnapshot, type BuildSnapshotOptions, type TrackerMode };

const VALID_TRACKERS = new Set<TrackerMode>(['auto', 'beads', 'github', 'git-only']);
const MAX_SNAPSHOT_BYTES = 128 * 1024 * 1024;
const MAX_OVERLAY_BYTES = 16 * 1024 * 1024;

/** Fixed multiline usage error printed verbatim (never truncated to one line by diagnostic screening, R3-29). */
class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UsageError';
  }
}

function usage(): string {
  return [
    'Usage:',
    '  trajectory <repo-path> [options]          Generate offline Trajectory site + snapshot.json',
    '  trajectory open <repo-path> [options]     Generate and serve on loopback with tokenized auth (SEC-1)',
    '  trajectory status <repo-path> [--out <dir>] Show summary of latest generated snapshot',
    '  trajectory list                           List generated Trajectory sites in XDG state dir',
    '  trajectory validate <snapshot.json>       Validate snapshot schema, digest, and graph invariants',
    '  trajectory export-site <snapshot.json> --out <trajectory.json> [--repo <dir>]',
    '  trajectory export-v02 <snapshot.json> --out <dir> [--max-items <n>] [--repo <dir>]',
    '  trajectory benchmark [--synthetic] [--repos <dir1,dir2>] [--tracker <mode>] [--max-commits <n>] [--out <file>]',
    '                         (benchmark --out writes Markdown by default, or JSON when ending in .json)',
    '',
    'Options:',
    '  --out <dir>            Output directory outside any Git checkout (default: XDG state dir)',
    '  --tracker <mode>       auto | beads | github | git-only (default: auto; auto uses local .beads,',
    '                         else queries GitHub via gh over network if origin is github.com;',
    '                         use --tracker git-only for strictly offline runs — server-backed Beads',
    '                         may contact its configured Dolt server)',
    '  --since <snapshot>     Explicit prior snapshot.json for Change review deltas',
    '  --no-since             Disable automatic delta loading from prior output snapshot',
    '  --overlay <file>       Editorial overlay JSON (projectName, areas, bets, guidance, capability,',
    '                         syntheticUsage; see packages/trajectory-core/README.md)',
    '  --site-json <file>     Also write site-contract v1 trajectory.json (outside any Git checkout)',
    '  --max-items <n>        Max items for export-v02 slice (default: 50, max: 65)',
    '  --no-history           Skip per-item bd history/comments loops (auto-skipped >500 items)',
    '  --full-html            Disable >30d closed-item HTML prose compaction (auto-enabled >1000 items)',
    '  --max-commits <n>      Max commits to scan (default: 10000)',
    '  --serve                Start SEC-1 loopback preview server (prints tokenized URL required for access)',
    '  --host <host>          Bind host for --serve: loopback only (127.0.0.1, localhost, or ::1)',
    '  --port <n>             Bind port for --serve (default: 0 ephemeral)',
    '',
    'Safety notes:',
    '  - Generated index.html is strictly offline (zero external assets).',
    '  - All write commands refuse writing inside any Git checkout (SEC-4).',
    '',
  ].join('\n');
}

function parseTrackerMode(raw: string | undefined): TrackerMode {
  if (raw === undefined) return 'auto';
  if (!VALID_TRACKERS.has(raw as TrackerMode)) {
    throw new Error(`Invalid --tracker value "${raw}". Expected one of: auto, beads, github, git-only`);
  }
  return raw as TrackerMode;
}

function parseStrictInt(raw: string | undefined, name: string, fallback: number, min: number, max: number): number {
  if (raw === undefined) return fallback;
  if (!/^\d+$/.test(raw)) {
    throw new Error(`Invalid ${name} value: "${raw}" (expected integer ${min}..${max})`);
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`Invalid ${name} value: "${raw}" (expected integer ${min}..${max})`);
  }
  return n;
}

interface AdmittedSnapshotIdentity {
  snapshot: TrajectorySnapshot;
  raw: string;
  /** Original declared digest verified via `matchesSnapshotDigest` before key-sorted recomputation (R5-01 / S-01). */
  verifiedDeclaredDigest?: string;
  rawSha256: string;
}

function parseValidatedSnapshotWithIdentity(
  raw: string,
  filePath: string,
  label: string,
): { snapshot: TrajectorySnapshot; verifiedDeclaredDigest?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid JSON syntax in ${label} "${filePath}"`);
  }
  const initial = parsed as TrajectorySnapshot;
  const preIssues = validateSnapshot(initial);
  if (preIssues.length > 0) {
    throw new Error(`Invalid ${label} "${filePath}": ${preIssues.slice(0, 5).map((i) => `${i.code}: ${i.message}`).join('; ')}`);
  }
  // Verify declared digest matches the file's canonical (or compatible legacy v1) content before re-screening (Claude Med #1 / R2-01 / ASR-10 / Codex R2-11).
  if (initial.digest !== undefined && !matchesSnapshotDigest(initial, initial.digest)) {
    throw new Error(
      `Invalid ${label} "${filePath}": DIGEST_MISMATCH: snapshot content does not match declared digest (earliest supported and tested historical v1 producer is commit 1f955e285; earlier snapshots may require regeneration)`,
    );
  }
  const verifiedDeclaredDigest = typeof initial.digest === 'string' ? initial.digest : undefined;
  const admitted = screenImportedSnapshot(initial, createScreener());
  const postIssues = validateSnapshot(admitted);
  if (postIssues.length > 0) {
    throw new Error(`Admitted ${label} "${filePath}" failed post-screening invariants: ${postIssues.slice(0, 5).map((i) => `${i.code}: ${i.message}`).join('; ')}`);
  }
  return { snapshot: admitted, verifiedDeclaredDigest };
}

/**
 * Shared canonical admission boundary (SEC-5, R3-04, R5-14, R5-01, S-01):
 * reads bounded regular file, validates raw shape/invariants + digest, rebuilds strictly allowlisted & screened snapshot,
 * re-validates the canonical result, and returns both the verified original declared digest and serialized-byte SHA-256.
 */
function readValidatedSnapshotWithRaw(
  filePath: string,
  label = 'snapshot',
): AdmittedSnapshotIdentity {
  let raw: string | null;
  try {
    raw = readRegularFileBounded(filePath, MAX_SNAPSHOT_BYTES);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'E_NON_REGULAR_FILE' || code === 'E_FILE_TOO_LARGE' || !code) {
      throw new Error(`Cannot read ${label} "${filePath}": ${sanitizeDiagnostic(err)}`);
    }
    throw new Error(`Cannot read ${label} "${filePath}" (${code})`);
  }
  if (raw === null) {
    throw new Error(`Cannot read ${label} "${filePath}" (ENOENT)`);
  }
  const { snapshot, verifiedDeclaredDigest } = parseValidatedSnapshotWithIdentity(raw, filePath, label);
  return { snapshot, raw, verifiedDeclaredDigest, rawSha256: sha256Utf8(raw) };
}

function loadValidatedSnapshot(filePath: string, label = 'snapshot'): TrajectorySnapshot {
  return readValidatedSnapshotWithRaw(filePath, label).snapshot;
}

type CommittedFileResult =
  | { status: 'admitted'; loaded: AdmittedSnapshotIdentity }
  | { status: 'missing' }
  | { status: 'uncommitted' }
  | { status: 'invalid'; error: unknown }
  | { status: 'io-error'; error: unknown };

/**
 * Shared committed-file admission helper used by both automatic `--since` loading and publication baseline preservation
 * (Codex R2-02 / R3-01: distinguishes missing, definitively invalid/uncommitted content, and indeterminate I/O failures).
 */
function loadCommittedSnapshot(
  outDir: string,
  filename: 'snapshot.json' | 'baseline-snapshot.json',
  pubState: PublicationStateInspection,
  readFile: (filePath: string, maxBytes: number) => string | null = readRegularFileBounded,
): CommittedFileResult {
  const snapPath = join(outDir, filename);
  let raw: string | null;
  try {
    raw = readFile(snapPath, MAX_SNAPSHOT_BYTES);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'E_NON_REGULAR_FILE' || code === 'E_FILE_TOO_LARGE') {
      return { status: 'invalid', error };
    }
    return { status: 'io-error', error };
  }
  if (raw === null) return { status: 'missing' };
  try {
    const { snapshot, verifiedDeclaredDigest } = parseValidatedSnapshotWithIdentity(raw, snapPath, `prior ${filename}`);
    if (!pubState.matchesFile(filename, raw, snapshot.digest, verifiedDeclaredDigest)) {
      return { status: 'uncommitted' };
    }
    return { status: 'admitted', loaded: { snapshot, raw, verifiedDeclaredDigest, rawSha256: sha256Utf8(raw) } };
  } catch (error) {
    return { status: 'invalid', error };
  }
}

export function loadCompatiblePriorSnapshot(
  outDir: string,
  requestedTracker: TrackerMode,
  readFile: (filePath: string, maxBytes: number) => string | null = readRegularFileBounded,
): TrajectorySnapshot | undefined {
  // Use shared publication-state interpreter binding exact serialized snapshot bytes (with legacy digest compatibility via verifiedDeclaredDigest, R4-01 / R5-01 / S-01 / Codex R4-01).
  const pubState = inspectPublicationState(outDir, readFile);
  if (pubState.kind === 'io-error') {
    throw new Error(
      `Cannot read ${TRAJECTORY_PUBLICATION_MARKER} in ${outDir} (${sanitizeDiagnostic(pubState.ioError)}); retry or pass --no-since to ignore prior comparison.`,
    );
  }
  if (pubState.kind === 'corrupt') {
    process.stderr.write(`warning: ignoring automatic prior baseline in ${outDir} (publication completion marker is unreadable or invalid)\n`);
    return undefined;
  }
  if (pubState.kind === 'publishing') {
    process.stderr.write(`warning: prior publication in ${outDir} did not complete; admitting only previously committed baseline snapshots\n`);
  }

  // Try latest snapshot.json first; if git-only/incomplete or uncommitted, fall back to last committed baseline-snapshot.json.
  // Indeterminate filesystem I/O errors fail closed so a transient fault never erases the comparison window (Codex R4-01).
  for (const filename of ['snapshot.json', 'baseline-snapshot.json'] as const) {
    const admitted = loadCommittedSnapshot(outDir, filename, pubState, readFile);
    if (admitted.status === 'missing') continue;
    if (admitted.status === 'io-error') {
      throw new Error(
        `Cannot read prior ${filename} in ${outDir} (${sanitizeDiagnostic(admitted.error)}); retry or pass --no-since to ignore prior comparison.`,
      );
    }
    if (admitted.status === 'uncommitted') {
      process.stderr.write(`warning: ignoring uncommitted prior ${filename} in ${outDir} (does not match last completed publication)\n`);
      continue;
    }
    if (admitted.status === 'invalid') {
      process.stderr.write(`warning: ignoring prior ${filename} (${sanitizeDiagnostic(admitted.error)})\n`);
      continue;
    }
    const prior = admitted.loaded.snapshot;
    if (requestedTracker !== 'auto' && prior.project.tracker !== requestedTracker) continue;
    if (isTrackerUnavailable(prior.coverage.trackerStatus) || !prior.coverage.populationComplete) continue;
    if (Date.parse(prior.at) > Date.now() + 60_000) continue;
    return prior;
  }
  return undefined;
}

function formatCliItemPopulation(snapshot: TrajectorySnapshot): string {
  const cov = snapshot.coverage;
  if (isTrackerUnavailable(cov.trackerStatus)) {
    return `0 captured (tracker ${cov.trackerStatus}; total unknown)`;
  }
  return cov.populationComplete
    ? `${snapshot.items.length} items`
    : `${snapshot.items.length} shown (partial; total unknown)`;
}

export function inspectBaselineFile(
  outDir: string,
  pubState: PublicationStateInspection,
  readFile: (filePath: string, maxBytes: number) => string | null = readRegularFileBounded,
): BaselineFileCheck | undefined {
  if (pubState.kind !== 'complete') return undefined;
  const basePath = join(outDir, 'baseline-snapshot.json');
  let raw: string | null;
  try {
    raw = readFile(basePath, MAX_SNAPSHOT_BYTES);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'E_NON_REGULAR_FILE' || code === 'E_FILE_TOO_LARGE') {
      return { exists: true, readable: false };
    }
    return { exists: true, readable: false, ioError: true };
  }
  if (raw === null) return { exists: false, readable: false };
  const expected = pubState.resolveExpectedFile('baseline-snapshot.json');
  if (expected.kind === 'sha') {
    return { exists: true, readable: true, rawBytes: raw };
  }
  try {
    const { snapshot, verifiedDeclaredDigest } = parseValidatedSnapshotWithIdentity(raw, basePath, 'baseline-snapshot.json');
    return {
      exists: true,
      readable: true,
      rawBytes: raw,
      contentDigest: snapshot.digest,
      declaredDigest: verifiedDeclaredDigest,
    };
  } catch {
    return { exists: true, readable: false, rawBytes: raw };
  }
}

/**
 * Transactional flat-directory generation publisher (R4-01, R4-02, R5-01..R5-03, R5-F1, ASR-01, ASR-02, Neon S-2):
 * reuses `inspectPublicationState().resolveExpectedFile` for one authoritative migration/admission policy,
 * materializes `baseline-snapshot.json` when upgrading a single-file legacy directory on a non-baseline run,
 * commits the final `complete` marker inside `publishBatchAcrossDirs`, and sweeps dead-PID artifacts post-commit.
 */
export function publishGenerationWithMarker(options: {
  outDir: string;
  dirIdentity: DirIdentity;
  snapshot: Pick<TrajectorySnapshot, 'at' | 'digest'>;
  snapJson: string;
  writesBaseline: boolean;
  staticHtml: string;
  siteTarget?: { dirPath: string; expectedIdentity: DirIdentity; name: string; content: string };
  hooks?: {
    readFile?: (filePath: string, maxBytes: number) => string | null;
    onBeforeRename?: (name: string) => void;
    onBeforeRollback?: (name: string) => void;
    restorePriorMarker?: (prior: PublicationMarker | null, kind: PublicationStateInspection['kind']) => void;
  };
}): void {
  const { outDir, dirIdentity, snapshot, snapJson, writesBaseline, staticHtml, siteTarget } = options;
  const readFile = options.hooks?.readFile ?? readRegularFileBounded;
  const snapSha = sha256Utf8(snapJson);
  const prevPubState = inspectPublicationState(outDir, readFile);
  if (prevPubState.kind === 'io-error') {
    throw new Error(
      `Cannot read ${TRAJECTORY_PUBLICATION_MARKER} in ${outDir} (${sanitizeDiagnostic(prevPubState.ioError)}); aborting publication before modifying output files.`,
    );
  }
  const priorCompleteMarker: PublicationMarker | null = prevPubState.kind === 'complete' ? prevPubState.marker : null;

  const isUsableBaseline = (snap: TrajectorySnapshot): boolean =>
    !isTrackerUnavailable(snap.coverage.trackerStatus) && snap.coverage.populationComplete;

  // Verify actual on-disk committed files via the single shared admission helper so missing, damaged, or
  // interrupted baseline files never defeat baseline preservation during non-baseline runs, while indeterminate
  // filesystem I/O errors abort BEFORE writing the publishing marker in BOTH publication modes so untouched
  // prior baselines remain admissible after interruption (Codex R2-02 / R3-01 / R4-02).
  const committedSnapRes = loadCommittedSnapshot(outDir, 'snapshot.json', prevPubState, readFile);
  const committedBaseRes = loadCommittedSnapshot(outDir, 'baseline-snapshot.json', prevPubState, readFile);
  if (committedBaseRes.status === 'io-error') {
    throw new Error(
      `Cannot read existing baseline-snapshot.json in ${outDir} (${sanitizeDiagnostic(committedBaseRes.error)}); aborting publication to preserve comparison baseline.`,
    );
  }
  if (committedSnapRes.status === 'io-error') {
    throw new Error(
      `Cannot read existing snapshot.json in ${outDir} (${sanitizeDiagnostic(committedSnapRes.error)}); aborting publication before modifying output files.`,
    );
  }
  const committedSnap = committedSnapRes.status === 'admitted' ? committedSnapRes.loaded : undefined;
  const committedBase = committedBaseRes.status === 'admitted' ? committedBaseRes.loaded : undefined;

  const committedDigestFor = (
    fname: 'snapshot.json' | 'baseline-snapshot.json',
    loaded: AdmittedSnapshotIdentity | undefined,
  ): string | null => {
    if (!loaded) return null;
    if (fname === 'snapshot.json') {
      return prevPubState.marker?.committedDigest ?? loaded.verifiedDeclaredDigest ?? loaded.snapshot.digest ?? null;
    }
    const markerBase =
      prevPubState.marker?.baselineDigest !== undefined
        ? prevPubState.marker.baselineDigest
        : prevPubState.marker?.committedDigest;
    return markerBase ?? loaded.verifiedDeclaredDigest ?? loaded.snapshot.digest ?? null;
  };

  const prevCommittedDigest = committedDigestFor('snapshot.json', committedSnap);
  const prevCommittedSnapshotSha = committedSnap?.rawSha256 ?? null;
  let prevBaselineDigest: string | null = null;
  let prevCommittedBaselineSha: string | null = null;
  let materializeBaselineRaw: string | undefined;

  if (committedBase && isUsableBaseline(committedBase.snapshot)) {
    prevBaselineDigest = committedDigestFor('baseline-snapshot.json', committedBase);
    prevCommittedBaselineSha = committedBase.rawSha256;
  } else if (!writesBaseline && committedSnap && isUsableBaseline(committedSnap.snapshot)) {
    // No admissible complete baseline-snapshot.json on disk (missing, damaged, or interrupted);
    // materialize the verified committed complete snapshot.json transactionally before overwriting it (ASR-02 / Codex R2-02).
    materializeBaselineRaw = committedSnap.raw;
    prevBaselineDigest = committedDigestFor('snapshot.json', committedSnap);
    prevCommittedBaselineSha = committedSnap.rawSha256;
  }

  const completeMarkerContent = serializePublicationMarker({
    status: 'complete',
    committedDigest: snapshot.digest ?? null,
    baselineDigest: writesBaseline ? (snapshot.digest ?? null) : prevBaselineDigest,
    committedSnapshotSha: snapSha,
    committedBaselineSha: writesBaseline ? snapSha : prevCommittedBaselineSha,
    at: snapshot.at,
  });

  const filesToPublish: Array<{ name: string; content: string; mode: number }> = [
    { name: 'index.html', content: staticHtml, mode: 0o600 },
  ];
  if (siteTarget && siteTarget.dirPath === outDir) {
    filesToPublish.push({ name: siteTarget.name, content: siteTarget.content, mode: 0o600 });
  }
  if (writesBaseline) {
    filesToPublish.push({ name: 'baseline-snapshot.json', content: snapJson, mode: 0o600 });
  } else if (materializeBaselineRaw !== undefined) {
    filesToPublish.push({ name: 'baseline-snapshot.json', content: materializeBaselineRaw, mode: 0o600 });
  }
  filesToPublish.push({ name: 'snapshot.json', content: snapJson, mode: 0o600 });
  // Final transactional entry: commits exact serialized generation hashes only after every target succeeds (R4-02).
  filesToPublish.push({ name: TRAJECTORY_PUBLICATION_MARKER, content: completeMarkerContent, mode: 0o600 });

  const pubGroups: PublicationGroup[] = [];
  if (siteTarget && siteTarget.dirPath !== outDir) {
    pubGroups.push({
      dirPath: siteTarget.dirPath,
      expectedIdentity: siteTarget.expectedIdentity,
      files: [{ name: siteTarget.name, content: siteTarget.content, mode: 0o600 }],
    });
  }
  pubGroups.push({ dirPath: outDir, expectedIdentity: dirIdentity, files: filesToPublish });

  writePublicationMarker(outDir, dirIdentity, {
    status: 'publishing',
    committedDigest: prevCommittedDigest,
    baselineDigest: prevBaselineDigest,
    committedSnapshotSha: prevCommittedSnapshotSha,
    committedBaselineSha: prevCommittedBaselineSha,
    ...(snapshot.digest ? { pendingDigest: snapshot.digest } : {}),
    at: snapshot.at,
  });
  try {
    publishBatchAcrossDirs(
      pubGroups,
      options.hooks
        ? { onBeforeRename: options.hooks.onBeforeRename, onBeforeRollback: options.hooks.onBeforeRollback }
        : undefined,
    );
  } catch (pubErr) {
    if (!(pubErr instanceof PublicationRecoveryError)) {
      try {
        if (options.hooks?.restorePriorMarker) {
          options.hooks.restorePriorMarker(priorCompleteMarker, prevPubState.kind);
        } else if (priorCompleteMarker) {
          // Restore prior completion marker directly without field-by-field reconstruction (Claude cleanup).
          const { schema: _omitSchema, ...priorFields } = priorCompleteMarker;
          writePublicationMarker(outDir, dirIdentity, priorFields);
        } else if (prevPubState.kind === 'legacy') {
          unlinkSync(join(outDir, TRAJECTORY_PUBLICATION_MARKER));
        }
      } catch (markerErr) {
        // Surface marker restoration/removal failure with recovery instructions while retaining the original cause (R5-03).
        const baseMsg = pubErr instanceof Error ? pubErr.message : String(pubErr);
        const markerMsg = markerErr instanceof Error ? markerErr.message : String(markerErr);
        const action = priorCompleteMarker
          ? `Restore or reconcile ${TRAJECTORY_PUBLICATION_MARKER} left in publishing state (rerun Trajectory) (dir: ${outDir})`
          : `Remove stale ${TRAJECTORY_PUBLICATION_MARKER} left in publishing state (or rerun Trajectory) (dir: ${outDir})`;
        throw new PublicationRecoveryError(
          `Rollback restored output files, but failed to restore ${TRAJECTORY_PUBLICATION_MARKER} (${markerMsg}; cause: ${baseMsg})`,
          [action],
        );
      }
    }
    throw pubErr;
  }
  // Clean up ONLY dead-PID `.tmp` staging files for Trajectory's exact owned filenames (and `.claim` files in outDir);
  // never auto-delete `.bak` rollback recovery backups or unrelated files (Claude F1 / Codex R2-01).
  sweepDeadPidArtifacts(outDir, {
    ownedTargetNames: [
      'index.html',
      'snapshot.json',
      'baseline-snapshot.json',
      TRAJECTORY_PUBLICATION_MARKER,
      ...(siteTarget && siteTarget.dirPath === outDir ? [siteTarget.name] : []),
    ],
    includeLockClaims: true,
  });
  if (siteTarget && siteTarget.dirPath !== outDir) {
    sweepDeadPidArtifacts(siteTarget.dirPath, {
      ownedTargetNames: [siteTarget.name],
      includeLockClaims: false,
    });
  }
}

function loadRawOverlay(filePath: string): EditorialOverlay {
  let raw: string | null;
  try {
    raw = readRegularFileBounded(filePath, MAX_OVERLAY_BYTES);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'E_NON_REGULAR_FILE' || code === 'E_FILE_TOO_LARGE' || !code) {
      throw new Error(`Cannot read --overlay "${filePath}": ${sanitizeDiagnostic(err)}`);
    }
    throw new Error(`Cannot read --overlay "${filePath}" (${code})`);
  }
  if (raw === null) {
    throw new Error(`Cannot read --overlay "${filePath}" (ENOENT)`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid JSON syntax in --overlay "${filePath}"`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Invalid --overlay "${filePath}": expected JSON object`);
  }
  return parsed as EditorialOverlay;
}

async function runCliInner(argv: string[]): Promise<number> {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(usage());
    return 0;
  }

  const cmd = argv[0]!;

  if (cmd === 'validate') {
    const parsed = parseArgs({ args: argv.slice(1), allowPositionals: true, strict: true });
    if (parsed.positionals.length !== 1) {
      throw new UsageError('Usage: trajectory validate <snapshot.json>\n');
    }
    const snapshot = loadValidatedSnapshot(resolvePathFailClosed(parsed.positionals[0]!));
    process.stdout.write(`valid: ${formatCliItemPopulation(snapshot)}, ${snapshot.areas.length} areas\n`);
    return 0;
  }

  if (cmd === 'export-site') {
    const parsed = parseArgs({
      args: argv.slice(1),
      allowPositionals: true,
      strict: true,
      options: {
        out: { type: 'string' },
        repo: { type: 'string' },
      },
    });
    const file = parsed.positionals[0];
    const out = parsed.values.out;
    if (!file || !out || parsed.positionals.length !== 1) {
      throw new UsageError('Usage: trajectory export-site <snapshot.json> --out <trajectory.json> [--repo <dir>]\n');
    }
    const resolvedIn = resolvePathFailClosed(file);
    const safeOut = assertOutsideAnyGitRepo(out, parsed.values.repo);
    if (resolvedIn === safeOut) {
      throw new Error(`Refusing to overwrite input snapshot file: ${out}`);
    }
    if (isReservedTrajectoryFilename(basename(safeOut))) {
      throw new Error(`Refusing to write export-site to reserved Trajectory file: ${safeOut}`);
    }
    const snapshot = loadValidatedSnapshot(resolvedIn);
    const record = toSiteContract(snapshot);
    const outParent = dirname(safeOut);
    withDirLock(outParent, (parentId) => {
      assertOutsideAnyGitRepo(safeOut, parsed.values.repo);
      publishFilesAtomically(outParent, parentId, [{ name: basename(safeOut), content: JSON.stringify(record, null, 2) + '\n', mode: 0o600 }]);
    });
    const sitePopSuffix =
      isTrackerUnavailable(snapshot.coverage.trackerStatus) || !snapshot.coverage.populationComplete
        ? ` (items: ${formatCliItemPopulation(snapshot)})`
        : '';
    process.stdout.write(`exported: ${record.entities.length} entities, ${record.links.length} links${sitePopSuffix} -> ${safeOut}\n`);
    return 0;
  }

  if (cmd === 'export-v02') {
    const parsed = parseArgs({
      args: argv.slice(1),
      allowPositionals: true,
      strict: true,
      options: {
        out: { type: 'string' },
        'max-items': { type: 'string' },
        repo: { type: 'string' },
      },
    });
    const file = parsed.positionals[0];
    const outDir = parsed.values.out;
    if (!file || !outDir || parsed.positionals.length !== 1) {
      throw new UsageError('Usage: trajectory export-v02 <snapshot.json> --out <dir> [--max-items <n>] [--repo <dir>]\n');
    }
    const maxItems = parseStrictInt(parsed.values['max-items'], '--max-items', 50, 1, 65);
    const resolvedIn = resolvePathFailClosed(file);
    const safeOutDir = assertOutsideAnyGitRepo(outDir, parsed.values.repo);
    if (resolvedIn === join(safeOutDir, 'snapshot.nt') || resolvedIn === join(safeOutDir, 'authority.json')) {
      throw new Error(`Refusing to overwrite input snapshot file inside ${outDir}`);
    }
    const snapshot = loadValidatedSnapshot(resolvedIn);
    const exported = exportProfile02(snapshot, { maxItems });
    withDirLock(safeOutDir, (outDirId) => {
      assertOutsideAnyGitRepo(safeOutDir, parsed.values.repo);
      publishFilesAtomically(safeOutDir, outDirId, [
        { name: 'snapshot.nt', content: exported.ntriples, mode: 0o600 },
        { name: 'authority.json', content: JSON.stringify(exported.authority, null, 2) + '\n', mode: 0o600 },
      ]);
    });
    const v02ItemsText = isTrackerUnavailable(snapshot.coverage.trackerStatus)
      ? formatCliItemPopulation(snapshot)
      : snapshot.coverage.populationComplete
        ? `${exported.includedItems}/${exported.totalItems} items`
        : `${exported.includedItems}/${exported.totalItems} shown (partial; total unknown)`;
    process.stdout.write(
      `exported-v02: ${v02ItemsText} (${exported.tripleCount} triples, ${exported.coverage}) -> ${safeOutDir}\n`,
    );
    return 0;
  }

  if (cmd === 'status') {
    const parsed = parseArgs({
      args: argv.slice(1),
      allowPositionals: true,
      strict: true,
      options: { out: { type: 'string' } },
    });
    if (parsed.positionals.length !== 1) {
      throw new UsageError('Usage: trajectory status <repo-path> [--out <dir>]\n');
    }
    const absRepo = resolvePathFailClosed(parsed.positionals[0]!);
    const outDir = resolvePathFailClosed(parsed.values.out ?? defaultOutputDir(absRepo));
    const snapPath = join(outDir, 'snapshot.json');
    // Inspect publication marker BEFORE snapshot-existence shortcut so interrupted first publications are surfaced accurately (R5-04).
    const pubState = inspectPublicationState(outDir);
    if (!existsSync(snapPath)) {
      const missingStatus = pubState.describeStatus();
      if (missingStatus.warning) {
        throw new Error(`No Trajectory snapshot found at ${snapPath} (${missingStatus.warning})`);
      }
      if (pubState.kind === 'complete') {
        throw new Error(`No Trajectory snapshot found at ${snapPath} (completed publication marker exists, but snapshot.json is missing; rerun Trajectory to reconcile)`);
      }
      throw new Error(`No Trajectory snapshot found at ${snapPath}`);
    }
    const { snapshot: snap, raw: rawSnapBytes, verifiedDeclaredDigest } = readValidatedSnapshotWithRaw(snapPath);
    // Verify loaded snapshot identity against the requested repository when --out is specified (Codex R1-22 / R2-18).
    let identityMismatchNote: string | undefined;
    if (parsed.values.out && snap.project.tracker !== 'fixture') {
      if (!existsSync(absRepo)) {
        identityMismatchNote = `Repository path ${absRepo} was not found; displaying unverified snapshot from ${outDir}.`;
      } else {
        const head = await inspectGitHead(absRepo, createScreener());
        const expectedId = computeProjectId({
          repoUrl: head.repoUrl,
          repoPath: absRepo,
          name: basename(absRepo),
          tracker: snap.project.tracker,
        });
        const matchesRepo = sameProjectIdentity(snap.project, {
          id: expectedId,
          repoUrl: head.repoUrl,
          tracker: snap.project.tracker,
        });
        if (!matchesRepo) {
          identityMismatchNote = `Snapshot in ${outDir} belongs to a different repository than ${absRepo}.`;
        }
      }
    }
    const pubStatus = pubState.describeStatus(rawSnapBytes, snap.digest, verifiedDeclaredDigest, inspectBaselineFile(outDir, pubState));
    const publicationWarning = pubStatus.warning;
    const cov = snap.coverage;
    const index = buildDependencyIndex(snap.items);
    const openItems = index.live.filter(isOpenWork);
    const deferredCount = index.live.filter((t) => t.status === 'deferred').length;
    const unknownStatusCount = index.live.filter((t) => t.status === 'unknown').length;
    const blockedCount = openItems.filter((t) => isBlocked(t, index)).length;
    const unresolvedCount = openItems.filter((t) => !isBlocked(t, index) && hasUnresolvedDependency(t, index)).length;
    const depState = dependencyCoverageState(snap.project.tracker, cov);
    const blockedPart =
      depState === 'complete'
        ? `${blockedCount} blocked`
        : depState === 'partial'
          ? `${blockedCount} blocked (dependency coverage partial)`
          : `${blockedCount} marked blocked (dependencies not collected)`;
    const extraParts = [
      deferredCount ? `${deferredCount} deferred` : '',
      unknownStatusCount ? `${unknownStatusCount} unknown status` : '',
      blockedPart,
      unresolvedCount ? `${unresolvedCount} with unresolved prerequisites` : '',
    ].filter(Boolean);
    const countPart = `${openItems.length} open, ${extraParts.join(', ')}`;
    const trackerReasonText = formatScreeningReason(cov.trackerReason);
    const itemsLine = isTrackerUnavailable(cov.trackerStatus)
      ? `unknown (${cov.trackerStatus}: ${trackerReasonText ?? 'no tracker read'})`
      : cov.populationComplete
        ? `${snap.items.length} total (${countPart})`
        : `${snap.items.length} shown (${countPart}); total unknown (${trackerReasonText ?? 'partial'})`;
    const withheldCommitsPart = (cov.withheldCommitSubjects ?? 0) > 0
      ? `, ${cov.withheldCommitSubjects} commit subjects`
      : '';
    process.stdout.write(
      [
        ...(identityMismatchNote ? [`warning:  ${identityMismatchNote}`] : []),
        ...(publicationWarning ? [`warning:  ${publicationWarning}`] : []),
        `project:  ${snap.project.name} (${snap.project.tracker}, ${cov.trackerStatus})`,
        `captured: ${snap.at}${snap.previous ? ` (since ${snap.previous})` : ''}`,
        `head:     ${snap.sha || 'none'}`,
        `items:    ${itemsLine}`,
        `withheld: ${cov.withheldTitles} titles, ${cov.withheldFields} fields${withheldCommitsPart}`,
        `digest:   ${snap.digest ?? 'none'}`,
        `html:     ${join(outDir, 'index.html')}`,
      ].join('\n') + '\n',
    );
    return 0;
  }

  if (cmd === 'list') {
    const parsed = parseArgs({ args: argv.slice(1), allowPositionals: true, strict: true });
    if (parsed.positionals.length > 0) {
      throw new Error(`Unknown list argument(s): ${parsed.positionals.join(' ')}`);
    }
    const root = trajectoryStateRoot();
    if (!existsSync(root)) {
      process.stdout.write(`No Trajectory sites found in ${root}\n`);
      return 0;
    }
    const entries = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).sort((a, b) => compareText(a.name, b.name));
    const rows: string[] = [];
    for (const entry of entries) {
      const dir = join(root, entry.name);
      const snapPath = join(dir, 'snapshot.json');
      const pubState = inspectPublicationState(dir);
      // Report interrupted/corrupt marked directories even before snapshot.json exists while skipping unrelated empty dirs (R5-04).
      if (!existsSync(snapPath)) {
        if (pubState.kind === 'legacy') continue;
        const pubStatus = pubState.describeStatus();
        const statusTag = pubStatus.listTag ?? '[missing snapshot]';
        rows.push(`${entry.name}\tmissing-snapshot ${statusTag}\t-\t-\t${dir}`);
        continue;
      }
      try {
        const { snapshot: snap, raw: rawSnapBytes, verifiedDeclaredDigest } = readValidatedSnapshotWithRaw(snapPath);
        const pubStatus = pubState.describeStatus(rawSnapBytes, snap.digest, verifiedDeclaredDigest, inspectBaselineFile(dir, pubState));
        const cov = snap.coverage;
        const openCount = snap.items.filter(isOpenWork).length;
        const deferredCount = snap.items.filter((t) => !isClosed(t) && t.status === 'deferred').length;
        const unknownStatusCount = snap.items.filter((t) => !isClosed(t) && t.status === 'unknown').length;
        const openParts = [
          `${openCount} open`,
          ...(deferredCount ? [`${deferredCount} deferred`] : []),
          ...(unknownStatusCount ? [`${unknownStatusCount} unknown status`] : []),
        ];
        const openPart = openParts.join(', ');
        const countText = isTrackerUnavailable(cov.trackerStatus)
          ? `unknown (${cov.trackerStatus})`
          : cov.populationComplete
            ? `${snap.items.length} items (${openPart})`
            : `${snap.items.length} shown (${openPart}, partial)`;
        const statusTag = pubStatus.listTag ? ` ${pubStatus.listTag}` : '';
        rows.push(`${snap.project.name}\t${snap.project.tracker}\t${countText}${statusTag}\t${snap.at}\t${dir}`);
      } catch {
        const pubStatus = pubState.describeStatus();
        const statusTag = pubStatus.listTag ? ` ${pubStatus.listTag}` : '';
        rows.push(`${entry.name}\tunreadable${statusTag}\t-\t-\t${dir}`);
      }
    }
    process.stdout.write((rows.length === 0 ? `No Trajectory sites found in ${root}` : rows.join('\n')) + '\n');
    return 0;
  }

  if (cmd === 'benchmark') {
    const parsed = parseArgs({
      args: argv.slice(1),
      allowPositionals: true,
      strict: true,
      options: {
        synthetic: { type: 'boolean', default: false },
        repos: { type: 'string' },
        tracker: { type: 'string' },
        'max-commits': { type: 'string' },
        out: { type: 'string' },
      },
    });
    if (parsed.positionals.length > 0) {
      throw new Error(`Unknown benchmark argument(s): ${parsed.positionals.join(' ')}`);
    }
    const tracker = parseTrackerMode(parsed.values.tracker);
    const maxCommits = parseStrictInt(parsed.values['max-commits'], '--max-commits', 10_000, 1, 1_000_000);
    const repoPaths = parsed.values.repos
      ? parsed.values.repos.split(',').map((s) => s.trim()).filter(Boolean).map((s) => resolvePathFailClosed(s))
      : [];
    const missingRepos = repoPaths.filter((p) => !existsSync(p));
    if (missingRepos.length > 0) {
      throw new Error(`Requested benchmark repo path(s) do not exist: ${missingRepos.join(', ')}`);
    }
    const outFile = parsed.values.out;
    let safeBenchOut: string | undefined;
    if (outFile) {
      safeBenchOut = assertOutsideAnyGitRepo(outFile);
      for (const r of repoPaths) assertOutsideAnyGitRepo(safeBenchOut, r);
      if (isReservedTrajectoryFilename(basename(safeBenchOut))) {
        throw new Error(`Refusing to write benchmark report to reserved Trajectory file: ${safeBenchOut}`);
      }
    }
    const rows: BenchmarkRow[] = [];
    if (parsed.values.synthetic || repoPaths.length === 0) {
      rows.push(...(await benchmarkSynthetic([100, 1000, 5000])));
    }
    for (const abs of repoPaths) {
      rows.push(await benchmarkRepo(abs, basename(abs), { maxCommits, withHistory: false, tracker }));
    }
    const now = new Date().toISOString();
    const report = outFile?.endsWith('.json')
      ? JSON.stringify({ generatedAt: now, node: process.version, rows }, null, 2) + '\n'
      : formatBenchmarkMarkdown(rows, now);
    if (safeBenchOut) {
      const benchParent = dirname(safeBenchOut);
      withDirLock(benchParent, (parentId) => {
        assertOutsideAnyGitRepo(safeBenchOut);
        for (const r of repoPaths) assertOutsideAnyGitRepo(safeBenchOut, r);
        publishFilesAtomically(benchParent, parentId, [{ name: basename(safeBenchOut), content: report, mode: 0o600 }]);
      });
      process.stdout.write(`benchmark report written -> ${safeBenchOut}\n`);
    } else {
      process.stdout.write(report);
    }
    const failed = rows.filter(
      (r) => !r.collectionOk || r.validationIssues > 0 || !r.reachCheckOk || !r.offlineAssetClean || !r.noScriptBreakout,
    );
    return failed.length > 0 ? 1 : 0;
  }

  // Default one-shot mode (`trajectory <repo-path>`) and `trajectory open <repo-path>`
  const openMode = cmd === 'open';
  const parsed = parseArgs({
    args: openMode ? argv.slice(1) : argv,
    allowPositionals: true,
    strict: true,
    options: {
      out: { type: 'string' },
      tracker: { type: 'string' },
      since: { type: 'string' },
      'no-since': { type: 'boolean', default: false },
      overlay: { type: 'string' },
      'site-json': { type: 'string' },
      'max-commits': { type: 'string' },
      host: { type: 'string' },
      port: { type: 'string' },
      'no-history': { type: 'boolean', default: false },
      'full-html': { type: 'boolean', default: false },
      serve: { type: 'boolean', default: false },
    },
  });

  if (parsed.positionals.length !== 1) {
    throw new UsageError(usage());
  }
  const repoPath = parsed.positionals[0]!;
  const tracker = parseTrackerMode(parsed.values.tracker);
  const maxCommits = parseStrictInt(parsed.values['max-commits'], '--max-commits', 10_000, 1, 1_000_000);
  const port = parseStrictInt(parsed.values.port, '--port', 0, 0, 65535);
  const serve = openMode || parsed.values.serve;
  const host = (parsed.values.host ?? '127.0.0.1').trim();

  // Fail-fast SEC-1 check BEFORE collection or filesystem writes.
  if (serve && !isAllowedBindHost(host)) {
    throw new Error(
      `Refusing unsafe bind address (SEC-1): "${host}". Plain HTTP is restricted strictly to loopback (127.0.0.1, localhost, ::1).`,
    );
  }

  const absRepo = resolvePathFailClosed(repoPath);
  if (!existsSync(absRepo)) {
    throw new Error(`Target path does not exist: ${absRepo}`);
  }
  const rawOutDir = parsed.values.out ?? defaultOutputDir(absRepo);
  // Unified SEC-4 containment rule returning ONE authoritative canonical path used for ALL writes (R4-03 / Claude #2).
  const outDir = assertOutsideAnyGitRepo(rawOutDir, absRepo);
  const safeOverlayPath = parsed.values.overlay ? resolvePathFailClosed(parsed.values.overlay) : undefined;
  const safeSincePath = parsed.values.since ? resolvePathFailClosed(parsed.values.since) : undefined;

  if (safeOverlayPath && dirname(safeOverlayPath) === outDir && isReservedTrajectoryFilename(basename(safeOverlayPath))) {
    throw new Error(`--overlay collides with reserved Trajectory file inside ${outDir}: ${basename(safeOverlayPath)}`);
  }

  const siteJsonFlag = parsed.values['site-json'];
  let safeSiteJson: string | undefined;
  if (siteJsonFlag) {
    safeSiteJson = assertOutsideAnyGitRepo(siteJsonFlag, absRepo);
    const siteBase = basename(safeSiteJson);
    if (isReservedTrajectoryFilename(siteBase)) {
      throw new Error(`--site-json collides with reserved Trajectory filename ${siteBase}`);
    }
    if (safeOverlayPath && safeSiteJson === safeOverlayPath) {
      throw new Error(`--site-json collides with input --overlay file: ${safeSiteJson}`);
    }
    if (safeSincePath && safeSiteJson === safeSincePath) {
      throw new Error(`--site-json collides with input --since file: ${safeSiteJson}`);
    }
  }

  // Acquire single-writer directory ownership across outDir (and cross-dir --site-json parent, if distinct)
  // in canonical sorted order to prevent deadlocks and coordinate rollback across both directories (R3-06 / R2-04).
  const siteParentDir = safeSiteJson ? dirname(safeSiteJson) : undefined;
  const lockTargets = siteParentDir && siteParentDir !== outDir ? [outDir, siteParentDir] : [outDir];
  const locks = acquireDirLocks(lockTargets);
  const dirIdentity = locks.identities.get(outDir)!;
  let lockTransferred = false;

  try {
    const rawOverlay = safeOverlayPath ? loadRawOverlay(safeOverlayPath) : undefined;
    let screenedOverlay: EditorialOverlay | undefined;

    let sinceSnapshot: TrajectorySnapshot | undefined;
    let autoSince = false;
    if (safeSincePath) {
      sinceSnapshot = loadValidatedSnapshot(safeSincePath, '--since snapshot');
    } else if (!parsed.values['no-since']) {
      sinceSnapshot = loadCompatiblePriorSnapshot(outDir, tracker);
      autoSince = Boolean(sinceSnapshot);
    }

    const snapshot = await buildSnapshot({
      repoPath: absRepo,
      overlay: rawOverlay,
      onScreenedOverlay: (ov) => {
        screenedOverlay = ov;
      },
      onWarning: (msg) => {
        process.stderr.write(`warning: ${msg}\n`);
      },
      sinceSnapshot,
      autoSince,
      tracker,
      withHistory: !parsed.values['no-history'],
      maxCommits,
    });

    const issues = validateSnapshot(snapshot);
    if (issues.length > 0) {
      throw new Error(`Generated snapshot failed validation: ${issues.slice(0, 5).map((i) => `${i.code}: ${i.message}`).join('; ')}`);
    }

    // Re-verify SEC-4 containment and directory inode identity right before staged atomic publication (R4-03 / R4-05).
    assertOutsideAnyGitRepo(outDir, absRepo);
    assertDirIdentity(outDir, dirIdentity);
    if (safeSiteJson) assertOutsideAnyGitRepo(safeSiteJson, absRepo);

    const renderOpts = { overlay: screenedOverlay, ...(parsed.values['full-html'] ? { compactClosedDays: 0 } : {}) };
    const staticHtml = renderTrajectoryHtml(snapshot, { ...renderOpts, enableFeedback: false });
    const htmlPath = join(outDir, 'index.html');
    const snapJson = JSON.stringify(snapshot);
    const snapBytes = Buffer.byteLength(snapJson, 'utf8');
    if (snapBytes > MAX_SNAPSHOT_BYTES) {
      throw new Error(
        `Generated snapshot (${snapBytes} bytes) exceeds maximum supported snapshot size (${MAX_SNAPSHOT_BYTES} bytes); rerun with --no-history or smaller --max-commits.`,
      );
    }
    const siteContent = safeSiteJson ? JSON.stringify(toSiteContract(snapshot), null, 2) + '\n' : undefined;
    const writesBaseline = !isTrackerUnavailable(snapshot.coverage.trackerStatus) && snapshot.coverage.populationComplete;

    publishGenerationWithMarker({
      outDir,
      dirIdentity,
      snapshot,
      snapJson,
      writesBaseline,
      staticHtml,
      ...(safeSiteJson && siteContent !== undefined && siteParentDir
        ? {
            siteTarget: {
              dirPath: siteParentDir,
              expectedIdentity: locks.identities.get(siteParentDir)!,
              name: basename(safeSiteJson),
              content: siteContent,
            },
          }
        : {}),
    });
    // Release external site-json directory lock immediately after coordinated publication succeeds.
    if (siteParentDir && siteParentDir !== outDir) {
      locks.releaseOne(siteParentDir);
    }

    const cov = snapshot.coverage;
    const countSummary = isTrackerUnavailable(cov.trackerStatus)
      ? `items unknown (${cov.trackerStatus})`
      : `${snapshot.items.length} items${cov.populationComplete ? '' : ' (partial)'}, ${snapshot.areas.length} areas`;
    process.stdout.write(
      `trajectory: ${snapshot.project.name} [${snapshot.project.tracker}] (${countSummary}, ${cov.withheldFields + cov.withheldTitles} withheld${snapshot.previous ? ', delta since ' + snapshot.previous.slice(0, 10) : ''}) -> ${htmlPath}\n`,
    );

    if (serve) {
      const feedbackToken = generateSessionToken();
      const liveHtml = renderTrajectoryHtml(snapshot, { ...renderOpts, enableFeedback: true, feedbackToken });
      const projectId = snapshot.project.id ?? computeProjectId({
        repoUrl: snapshot.project.repoUrl,
        repoPath: absRepo,
        name: snapshot.project.name,
        tracker: snapshot.project.tracker,
      });
      const started = await startLocalServer({
        html: liveHtml,
        outDir,
        validIds: new Set(snapshot.items.map((t) => t.id)),
        projectId,
        host,
        port,
        token: feedbackToken,
        releaseLock: () => locks.releaseOne(outDir),
        dirIdentity,
      });
      lockTransferred = true;
      process.stdout.write(`serving: ${started.authUrl}\n`);
      await new Promise<void>((res) => {
        const stop = () => {
          started.server.closeAllConnections?.();
          started.server.close(() => res());
        };
        process.once('SIGINT', stop);
        process.once('SIGTERM', stop);
      });
    }
    return 0;
  } finally {
    locks.release(lockTransferred ? outDir : undefined);
  }
}

export async function runCli(argv: string[]): Promise<number> {
  try {
    return await runCliInner(argv);
  } catch (err) {
    if (err instanceof UsageError) {
      process.stderr.write(err.message.endsWith('\n') ? err.message : `${err.message}\n`);
      return 1;
    }
    const msg = sanitizeDiagnostic(err);
    process.stderr.write(`${msg.endsWith('\n') ? msg : msg + '\n'}`);
    if (err instanceof PublicationRecoveryError) {
      for (const detail of err.recoveryDetails) {
        process.stderr.write(`${sanitizeDiagnostic(detail)}\n`);
      }
    }
    return 1;
  }
}
