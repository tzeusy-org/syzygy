import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  renameSync,
  statSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import { createServer, type Server } from 'node:http';
import { basename, dirname, join } from 'node:path';
import { compareText, isStrictIsoTimestamp, type FeedbackNote } from '../core/types.js';
import { assertOutsideAnyGitRepo } from './paths.js';
import { createScreener, type Screener } from './screen.js';

const MAX_FEEDBACK_NOTES = 500;
const MAX_STORE_BYTES = 512 * 1024;
const MAX_LOCK_BYTES = 128;
const FEEDBACK_SCHEMA = 'trajectory-feedback/v1' as const;
const ALLOWED_INTENTS = new Set<FeedbackNote['intent']>(['Question', 'Suggestion', 'Concern', 'Context']);
const LOCK_CONTENT_RE = /^(\d+):([0-9a-f]{16})\n?$/;
const TOKEN_HEX_RE = /^[0-9a-f]{48}$/;
const CANONICAL_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const ALLOWED_NOTE_KEYS = ['request', 'id', 'intent', 'text', 'at'] as const;

export const TRAJECTORY_LOCK_FILENAME = 'feedback-notes.lock' as const;
export const TRAJECTORY_PUBLICATION_MARKER = '.trajectory-published.json' as const;
const PUBLICATION_MARKER_SCHEMA = 'syzygy.trajectory.publication.v1' as const;
const MAX_PUBLICATION_MARKER_BYTES = 8 * 1024;
const HEX_64_MARKER_RE = /^[0-9a-f]{64}$/u;

export interface PublicationMarker {
  schema: typeof PUBLICATION_MARKER_SCHEMA;
  status: 'publishing' | 'complete';
  /** Content SHA-256 of last committed snapshot.json (retained for legacy marker compatibility). */
  committedDigest: string | null;
  /** Content SHA-256 of last committed baseline-snapshot.json (retained for legacy marker compatibility). */
  baselineDigest?: string | null;
  /** Exact serialized-byte SHA-256 of last committed snapshot.json (binds exact generation incl. at/previous/item.old/coverage; R4-01). */
  committedSnapshotSha?: string | null;
  /** Exact serialized-byte SHA-256 of last committed baseline-snapshot.json (R4-01). */
  committedBaselineSha?: string | null;
  pendingDigest?: string;
  at?: string;
}

export function sha256Utf8(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function serializePublicationMarker(marker: Omit<PublicationMarker, 'schema'>): string {
  const full: PublicationMarker = { schema: PUBLICATION_MARKER_SCHEMA, ...marker };
  return `${JSON.stringify(full)}\n`;
}

/** Reject collisions with reserved Trajectory state/publication filenames in any target directory (R5-03 / R3-15). */
export function isReservedTrajectoryFilename(name: string): boolean {
  return (
    name === 'index.html' ||
    name === 'snapshot.json' ||
    name === 'baseline-snapshot.json' ||
    name === TRAJECTORY_PUBLICATION_MARKER ||
    name === TRAJECTORY_LOCK_FILENAME ||
    name === `${TRAJECTORY_LOCK_FILENAME}.evict` ||
    name === 'feedback-notes.json' ||
    /^feedback-notes-[0-9a-f]+\.json$/.test(name) ||
    /\.tmp\.\d+\.[0-9a-f]+$/.test(name) ||
    /\.bak\.\d+\.[0-9a-f]+$/.test(name) ||
    /^feedback-notes\.lock\.claim\.\d+\.[0-9a-f]+$/.test(name)
  );
}

function parsePublicationMarkerRaw(raw: string): PublicationMarker | 'corrupt' {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return 'corrupt';
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 'corrupt';
  const rec = parsed as Record<string, unknown>;
  if (rec['schema'] !== PUBLICATION_MARKER_SCHEMA) return 'corrupt';
  if (rec['status'] !== 'publishing' && rec['status'] !== 'complete') return 'corrupt';
  const committed = rec['committedDigest'];
  if (committed !== null && (typeof committed !== 'string' || !HEX_64_MARKER_RE.test(committed))) return 'corrupt';
  const baseline = rec['baselineDigest'];
  if (baseline !== undefined && baseline !== null && (typeof baseline !== 'string' || !HEX_64_MARKER_RE.test(baseline))) {
    return 'corrupt';
  }
  const snapSha = rec['committedSnapshotSha'];
  if (snapSha !== undefined && snapSha !== null && (typeof snapSha !== 'string' || !HEX_64_MARKER_RE.test(snapSha))) {
    return 'corrupt';
  }
  const baseSha = rec['committedBaselineSha'];
  if (baseSha !== undefined && baseSha !== null && (typeof baseSha !== 'string' || !HEX_64_MARKER_RE.test(baseSha))) {
    return 'corrupt';
  }
  const pending = rec['pendingDigest'];
  if (pending !== undefined && (typeof pending !== 'string' || !HEX_64_MARKER_RE.test(pending))) return 'corrupt';
  const at = rec['at'];
  if (at !== undefined && (typeof at !== 'string' || !isStrictIsoTimestamp(at))) return 'corrupt';
  return {
    schema: PUBLICATION_MARKER_SCHEMA,
    status: rec['status'],
    committedDigest: committed,
    ...(baseline !== undefined ? { baselineDigest: baseline } : {}),
    ...(snapSha !== undefined ? { committedSnapshotSha: snapSha } : {}),
    ...(baseSha !== undefined ? { committedBaselineSha: baseSha } : {}),
    ...(pending !== undefined ? { pendingDigest: pending } : {}),
    ...(at !== undefined ? { at } : {}),
  };
}

export type ExpectedFileIdentity =
  | { kind: 'any' }
  | { kind: 'sha'; sha: string }
  | { kind: 'digest'; digest: string }
  | { kind: 'ambiguous' }
  | { kind: 'none' };

export interface BaselineFileCheck {
  exists: boolean;
  readable: boolean;
  /** True when reading the baseline failed with an indeterminate filesystem I/O or permissions error (Codex R4-03). */
  ioError?: boolean;
  rawBytes?: string;
  contentDigest?: string;
  declaredDigest?: string;
}

export interface PublicationStateInspection {
  kind: 'legacy' | 'complete' | 'publishing' | 'corrupt' | 'io-error';
  marker: PublicationMarker | null;
  /** Original filesystem I/O error when `kind === 'io-error'` (Codex R3-01). */
  ioError?: unknown;
  /** Single authoritative expected-file policy shared by admission, migration, `status`, and `list` (ASR-01 / Neon S-2). */
  resolveExpectedFile: (filename: 'snapshot.json' | 'baseline-snapshot.json') => ExpectedFileIdentity;
  /** Verify whether `rawBytes` of `snapshot.json` or `baseline-snapshot.json` match the exact last committed generation (R4-01 / R5-01 / R5-F1 / ASR-01). */
  matchesFile: (
    filename: 'snapshot.json' | 'baseline-snapshot.json',
    rawBytes: string,
    contentDigest?: string,
    declaredDigest?: string,
  ) => boolean;
  /** Consistent status/list warning and badge for an output directory including baseline integrity (R4-03 / S-04 / ASR-16 / Claude R3-4 / Codex R3-01). */
  describeStatus: (
    rawSnapshotBytes?: string,
    contentDigest?: string,
    declaredDigest?: string,
    baselineCheck?: BaselineFileCheck,
  ) => { warning?: string; listTag?: string };
}

/**
 * Shared publication-state interpreter used by automatic-prior admission, marker migration, `status`, and `list`
 * (R4-01 / R4-03 / R5-01 / R5-F1 / S-04 / ASR-01 / ASR-16 / Neon S-2 / Codex R3-01).
 */
export function inspectPublicationState(
  dirPath: string,
  readFile: (filePath: string, maxBytes: number) => string | null = readRegularFileBounded,
): PublicationStateInspection {
  const markerPath = join(dirPath, TRAJECTORY_PUBLICATION_MARKER);
  let kind: PublicationStateInspection['kind'];
  let marker: PublicationMarker | null = null;
  let ioError: unknown;
  try {
    const raw = readFile(markerPath, MAX_PUBLICATION_MARKER_BYTES);
    if (raw === null) {
      kind = 'legacy';
    } else {
      const parsed = parsePublicationMarkerRaw(raw);
      if (parsed === 'corrupt') {
        kind = 'corrupt';
      } else {
        kind = parsed.status;
        marker = parsed;
      }
    }
  } catch (err) {
    if (classifyRegularFileReadError(err) === 'invalid-file') {
      kind = 'corrupt';
    } else {
      kind = 'io-error';
      ioError = err;
    }
  }

  const resolveExpectedFile = (filename: 'snapshot.json' | 'baseline-snapshot.json'): ExpectedFileIdentity => {
    if (kind === 'legacy') return { kind: 'any' };
    if (!marker) return { kind: 'none' };
    const resolveLegacyDigest = (expectedDigest: string | null | undefined): ExpectedFileIdentity => {
      if (!expectedDigest) return { kind: 'none' };
      // Interrupted legacy digest-only marker: ambiguous when committed === pending (fail closed consistently everywhere, ASR-01).
      if (kind === 'publishing' && marker.pendingDigest !== undefined && expectedDigest === marker.pendingDigest) {
        return { kind: 'ambiguous' };
      }
      return { kind: 'digest', digest: expectedDigest };
    };
    if (filename === 'snapshot.json') {
      if (marker.committedSnapshotSha !== undefined) {
        return marker.committedSnapshotSha !== null ? { kind: 'sha', sha: marker.committedSnapshotSha } : { kind: 'none' };
      }
      return resolveLegacyDigest(marker.committedDigest);
    }
    if (marker.committedBaselineSha !== undefined) {
      return marker.committedBaselineSha !== null ? { kind: 'sha', sha: marker.committedBaselineSha } : { kind: 'none' };
    }
    if (
      marker.committedSnapshotSha !== undefined &&
      (marker.baselineDigest === undefined || marker.baselineDigest === marker.committedDigest)
    ) {
      return marker.committedSnapshotSha !== null ? { kind: 'sha', sha: marker.committedSnapshotSha } : { kind: 'none' };
    }
    const expectedDigest = marker.baselineDigest !== undefined ? marker.baselineDigest : marker.committedDigest;
    return resolveLegacyDigest(expectedDigest);
  };

  const matchesFile = (
    filename: 'snapshot.json' | 'baseline-snapshot.json',
    rawBytes: string,
    contentDigest?: string,
    declaredDigest?: string,
  ): boolean => {
    const expected = resolveExpectedFile(filename);
    if (expected.kind === 'any') return true;
    if (expected.kind === 'sha') return sha256Utf8(rawBytes) === expected.sha;
    if (expected.kind === 'digest') {
      return contentDigest === expected.digest || (declaredDigest !== undefined && declaredDigest === expected.digest);
    }
    return false;
  };

  const describeStatus = (
    rawSnapshotBytes?: string,
    contentDigest?: string,
    declaredDigest?: string,
    baselineCheck?: BaselineFileCheck,
  ): { warning?: string; listTag?: string } => {
    if (kind === 'io-error') {
      return {
        warning: `Publication completion marker in ${dirPath} could not be read due to an I/O or permissions error; check file permissions and disk health, then retry.`,
        listTag: '[publication marker unreadable]',
      };
    }
    if (kind === 'corrupt') {
      return {
        warning: `Publication completion marker in ${dirPath} is corrupt; rerun Trajectory to reconcile.`,
        listTag: '[corrupt publication marker]',
      };
    }
    if (kind === 'publishing') {
      return {
        warning: `Prior publication in ${dirPath} did not complete; rerun Trajectory to reconcile.`,
        listTag: '[incomplete publication]',
      };
    }
    if (
      kind === 'complete' &&
      rawSnapshotBytes !== undefined &&
      !matchesFile('snapshot.json', rawSnapshotBytes, contentDigest, declaredDigest)
    ) {
      return {
        warning: `Snapshot bytes in ${dirPath} disagree with the last completed publication; rerun Trajectory to reconcile.`,
        listTag: '[uncommitted snapshot mismatch]',
      };
    }
    if (kind === 'complete' && baselineCheck !== undefined) {
      const expectedBase = resolveExpectedFile('baseline-snapshot.json');
      const baselineRequired =
        expectedBase.kind === 'sha' ||
        (expectedBase.kind === 'digest' && marker?.baselineDigest !== undefined && marker.baselineDigest !== null);
      if (baselineRequired && !baselineCheck.exists) {
        return {
          warning: `Baseline snapshot in ${dirPath} is missing relative to the last completed publication; rerun Trajectory with a readable issue tracker to rebuild the comparison baseline.`,
          listTag: '[missing baseline]',
        };
      }
      if (baselineCheck.ioError) {
        return {
          warning: `Baseline snapshot in ${dirPath} could not be read due to an I/O or permissions error; check file permissions and disk health, then retry before rebuilding the comparison baseline.`,
          listTag: '[baseline unreadable]',
        };
      }
      if (
        baselineCheck.exists &&
        expectedBase.kind !== 'any' &&
        (!baselineCheck.readable ||
          baselineCheck.rawBytes === undefined ||
          !matchesFile('baseline-snapshot.json', baselineCheck.rawBytes, baselineCheck.contentDigest, baselineCheck.declaredDigest))
      ) {
        return {
          warning: `Baseline snapshot in ${dirPath} disagrees with the last completed publication; rerun Trajectory with a readable issue tracker to rebuild the comparison baseline.`,
          listTag: '[baseline mismatch]',
        };
      }
    }
    return {};
  };

  return { kind, marker, ...(ioError !== undefined ? { ioError } : {}), resolveExpectedFile, matchesFile, describeStatus };
}

/** Atomically write `.trajectory-published.json` after verifying directory identity & SEC-4 containment (R3-15). */
export function writePublicationMarker(
  dirPath: string,
  expectedIdentity: DirIdentity,
  marker: Omit<PublicationMarker, 'schema'>,
): void {
  assertDirIdentity(dirPath, expectedIdentity);
  assertOutsideAnyGitRepo(dirPath);
  writeFileAtomic(join(dirPath, TRAJECTORY_PUBLICATION_MARKER), serializePublicationMarker(marker), 0o600);
}

const READ_CHUNK_BYTES = 64 * 1024;

function codedError(message: string, code: string): NodeJS.ErrnoException {
  const err = new Error(message) as NodeJS.ErrnoException;
  err.code = code;
  return err;
}

export type RegularFileReadErrorKind = 'invalid-file' | 'io-error';

/**
 * Classify errors thrown by `readRegularFileBounded` (Codex S5-01):
 * - `'invalid-file'`: definitive structural/bounds rejection (`E_NON_REGULAR_FILE`, `E_FILE_TOO_LARGE`)
 * - `'io-error'`: indeterminate filesystem or permission failure (`EIO`, `EACCES`, `EPERM`, `ENOTDIR`, etc.)
 */
export function classifyRegularFileReadError(err: unknown): RegularFileReadErrorKind {
  const code = (err as NodeJS.ErrnoException | null | undefined)?.code;
  return code === 'E_NON_REGULAR_FILE' || code === 'E_FILE_TOO_LARGE' ? 'invalid-file' : 'io-error';
}

/**
 * Single-descriptor fail-closed bounded file read (R5-14 / R2-F1):
 * opens with `O_RDONLY | O_NONBLOCK | O_NOFOLLOW` so symlinks fail immediately (`ELOOP`) and FIFOs never hang,
 * verifies `fstatSync(fd).isFile()` and `st.size <= maxBytes`, and reads proportionally in <=64 KiB chunks up to
 * `maxBytes + 1` bytes from the SAME `fd` (avoiding upfront 128 MiB allocations on small files).
 * Returns `null` ONLY on `ENOENT`; all other errors (non-regular file, symlink, oversize, IO) throw with descriptive codes.
 */
export function readRegularFileBounded(filePath: string, maxBytes: number): string | null {
  let fd: number | undefined;
  try {
    const flags =
      constants.O_RDONLY |
      (constants.O_NONBLOCK ?? 0) |
      (constants.O_NOFOLLOW ?? 0);
    try {
      fd = openSync(filePath, flags);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') return null;
      if (code === 'ELOOP') {
        throw codedError(`Refusing to read symlink/non-regular file at ${filePath}`, 'E_NON_REGULAR_FILE');
      }
      throw err;
    }
    const st = fstatSync(fd);
    if (!st.isFile()) {
      throw codedError(`Refusing to read non-regular file at ${filePath}`, 'E_NON_REGULAR_FILE');
    }
    if (st.size > maxBytes) {
      throw codedError(`File exceeds maximum byte bound (${maxBytes} bytes): ${filePath}`, 'E_FILE_TOO_LARGE');
    }
    const chunks: Buffer[] = [];
    let total = 0;
    const limit = maxBytes + 1;
    while (total < limit) {
      const toRead = Math.min(READ_CHUNK_BYTES, limit - total);
      const chunk = Buffer.allocUnsafe(toRead);
      const n = readSync(fd, chunk, 0, toRead, null);
      if (n === 0) break;
      chunks.push(n === toRead ? chunk : chunk.subarray(0, n));
      total += n;
    }
    if (total > maxBytes) {
      throw codedError(`File exceeds maximum byte bound (${maxBytes} bytes): ${filePath}`, 'E_FILE_TOO_LARGE');
    }
    return total === 0 ? '' : Buffer.concat(chunks, total).toString('utf8');
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* ignore */ }
    }
  }
}

export interface DirIdentity {
  dev: number;
  ino: number;
}

interface FeedbackStoreEnvelope {
  schema: typeof FEEDBACK_SCHEMA;
  projectId: string;
  notes: FeedbackNote[];
}

/**
 * SEC-1 fail-closed bind guard (security.md §Non-negotiable rules):
 * Plain HTTP is restricted strictly to loopback (127.0.0.1, localhost, ::1).
 */
export function isAllowedBindHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return normalized === '127.0.0.1' || normalized === 'localhost' || normalized === '::1';
}

function isLoopbackAddress(address: string): boolean {
  const norm = address.trim().toLowerCase();
  return norm === '127.0.0.1' || norm === '::1' || norm === '::ffff:127.0.0.1';
}

/** Generate a 48-hex-char per-session cryptographic token for SEC-1 loopback authentication. */
export function generateSessionToken(): string {
  return randomBytes(24).toString('hex');
}

/** Constant-time token comparison guarded by strict ASCII hex grammar (never throws on multi-byte UTF-8, R3-03). */
function tokensEqual(provided: unknown, expected: string): boolean {
  if (typeof provided !== 'string' || !TOKEN_HEX_RE.test(provided) || !TOKEN_HEX_RE.test(expected)) {
    return false;
  }
  return timingSafeEqual(Buffer.from(provided, 'ascii'), Buffer.from(expected, 'ascii'));
}

/** Capture directory inode identity so long-lived writers fail closed if an alias changes beneath them (R3-06). */
export function captureDirIdentity(dirPath: string): DirIdentity {
  const st = statSync(dirPath);
  if (!st.isDirectory()) throw new Error(`Expected directory at ${dirPath}`);
  return { dev: st.dev, ino: st.ino };
}

export function assertDirIdentity(dirPath: string, expected: DirIdentity): void {
  const st = statSync(dirPath);
  if (!st.isDirectory() || st.dev !== expected.dev || st.ino !== expected.ino) {
    throw new Error(`SEC-4 fail-closed: output directory identity changed beneath ${dirPath}`);
  }
}

/**
 * Create a new file exclusively (`O_CREAT | O_EXCL | O_NOFOLLOW`), write all UTF-8 bytes, and propagate `closeSync`
 * errors on the success path while cleaning up the staged file on any write/close failure (R2-03).
 */
export function writeExclusiveFile(
  filePath: string,
  contents: string,
  mode = 0o600,
  ops: {
    openSync: typeof openSync;
    writeSync: typeof writeSync;
    closeSync: typeof closeSync;
    unlinkSync: typeof unlinkSync;
  } = { openSync, writeSync, closeSync, unlinkSync },
): void {
  // Single descriptor-ownership state prevents double-close on closeSync failure while cleaning staged file on any write/close error (R3-F3 / R3-13 / S-03).
  let openFd: number | null = ops.openSync(
    filePath,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0),
    mode,
  );
  let stagedPath: string | null = filePath;
  try {
    const data = Buffer.from(contents, 'utf8');
    let offset = 0;
    while (offset < data.length) {
      offset += ops.writeSync(openFd, data, offset, data.length - offset);
    }
    const fdToClose = openFd;
    openFd = null;
    ops.closeSync(fdToClose);
    stagedPath = null;
  } finally {
    if (openFd !== null) {
      try { ops.closeSync(openFd); } catch { /* preserve primary write error */ }
    }
    if (stagedPath !== null) {
      try { ops.unlinkSync(stagedPath); } catch { /* best-effort cleanup; preserve primary error */ }
    }
  }
}

/**
 * Exclusive atomic file replacement: stages exclusively via `writeExclusiveFile`, then renames atomically (R3-16).
 */
export function writeFileAtomic(filePath: string, contents: string, mode = 0o600): void {
  const suffix = randomBytes(8).toString('hex');
  const tmp = `${filePath}.tmp.${process.pid}.${suffix}`;
  writeExclusiveFile(tmp, contents, mode);
  try {
    renameSync(tmp, filePath);
  } catch (err) {
    try { unlinkSync(tmp); } catch { /* ignore */ }
    throw err;
  }
}

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // Treat only confirmed ESRCH as dead; EPERM or indeterminate errors remain conservatively alive (Codex R2-01).
    return (err as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

const DEAD_TMP_RE = /^(.+)\.tmp\.(\d+)\.([0-9a-f]{16})$/;
const DEAD_CLAIM_RE = /^feedback-notes\.lock\.claim\.(\d+)\.([0-9a-f]{16})$/;

/**
 * Remove ONLY orphaned Trajectory staging `.tmp.<dead-pid>.<16-hex>` files belonging strictly to `ownedTargetNames`
 * (plus `feedback-notes.lock.claim.<dead-pid>.<16-hex>` when `includeLockClaims` is true).
 * Never sweeps `.bak.*` recovery backups, unrelated files, `.evict` guards, live/indeterminate PIDs, or non-regular files
 * (Claude F1 / Codex R2-01).
 */
export function sweepDeadPidArtifacts(
  dirPath: string,
  options: { ownedTargetNames: readonly string[]; includeLockClaims?: boolean },
): number {
  const owned = new Set(options.ownedTargetNames.filter((n) => n.length > 0 && !n.includes('/') && !n.includes('\\')));
  const includeClaims = options.includeLockClaims === true;
  if (owned.size === 0 && !includeClaims) return 0;
  let entries: string[];
  try {
    entries = readdirSync(dirPath);
  } catch {
    return 0;
  }
  let removed = 0;
  for (const name of entries) {
    let pid: number | null = null;
    const tmpMatch = DEAD_TMP_RE.exec(name);
    if (tmpMatch && owned.has(tmpMatch[1]!)) {
      pid = Number(tmpMatch[2]);
    } else if (includeClaims) {
      const claimMatch = DEAD_CLAIM_RE.exec(name);
      if (claimMatch) pid = Number(claimMatch[1]);
    }
    if (pid === null || !Number.isInteger(pid) || pid <= 0 || pid === process.pid || isProcessAlive(pid)) continue;
    const fullPath = join(dirPath, name);
    try {
      const st = lstatSync(fullPath);
      if (!st.isFile()) continue;
      unlinkSync(fullPath);
      removed += 1;
    } catch {
      // best-effort cleanup after successful commit
    }
  }
  return removed;
}

/** Error surfaced when publication rollback cannot restore a backup or remove a newly created destination (R2-02 / R2-19). */
export class PublicationRecoveryError extends Error {
  readonly recoveryDetails: string[];
  constructor(message: string, recoveryDetails: string[]) {
    super(message);
    this.name = 'PublicationRecoveryError';
    this.recoveryDetails = recoveryDetails;
  }
}

export interface PublicationGroup {
  dirPath: string;
  expectedIdentity: DirIdentity;
  files: ReadonlyArray<{ name: string; content: string; mode?: number }>;
}

/**
 * Coordinated multi-directory staged publication (R4-05 / R5-02 / R1-02 / R2-02 / R2-04):
 * preflights every destination and stages all temporary files + hardlink backups across ALL groups before
 * renaming any destination, then rolls back committed destinations across all groups on failure—tracking
 * both failed backup restorations and failed removals of newly created destinations with concise basename-first
 * diagnostics plus per-path recovery details.
 */
export function publishBatchAcrossDirs(
  groups: ReadonlyArray<PublicationGroup>,
  options?: { onBeforeRename?: (name: string) => void; onBeforeRollback?: (name: string) => void },
): void {
  for (const g of groups) {
    const seenNames = new Set<string>();
    for (const f of g.files) {
      if (!f.name || f.name.includes('/') || f.name.includes('\\') || f.name === '.' || f.name === '..') {
        throw new Error(`Refusing unsafe publication filename: ${String(f.name)}`);
      }
      if (seenNames.has(f.name)) {
        throw new Error(`Duplicate publication filename in batch: ${f.name}`);
      }
      seenNames.add(f.name);
    }
    assertDirIdentity(g.dirPath, g.expectedIdentity);
    assertOutsideAnyGitRepo(g.dirPath);
    for (const f of g.files) {
      const dest = join(g.dirPath, f.name);
      try {
        const st = lstatSync(dest);
        if (!st.isFile()) {
          throw new Error(`Refusing to overwrite non-regular file at ${dest}`);
        }
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      }
    }
  }

  const staged: Array<{
    dirPath: string;
    name: string;
    tmp: string;
    dest: string;
    bak: string;
    existed: boolean;
    committed: boolean;
    preserveBak: boolean;
  }> = [];
  try {
    for (const g of groups) {
      for (const f of g.files) {
        const dest = join(g.dirPath, f.name);
        const tmp = `${dest}.tmp.${process.pid}.${randomBytes(8).toString('hex')}`;
        writeExclusiveFile(tmp, f.content, f.mode ?? 0o600);
        staged.push({ dirPath: g.dirPath, name: f.name, tmp, dest, bak: '', existed: false, committed: false, preserveBak: false });
      }
    }

    // Snapshot existing regular destination targets before any rename begins in any group.
    for (const entry of staged) {
      try {
        const st = lstatSync(entry.dest);
        if (!st.isFile()) {
          throw new Error(`Refusing to overwrite non-regular file at ${entry.dest}`);
        }
        const bak = `${entry.dest}.bak.${process.pid}.${randomBytes(8).toString('hex')}`;
        linkSync(entry.dest, bak);
        entry.bak = bak;
        entry.existed = true;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          entry.existed = false;
        } else {
          throw err;
        }
      }
    }

    for (const g of groups) {
      assertDirIdentity(g.dirPath, g.expectedIdentity);
      assertOutsideAnyGitRepo(g.dirPath);
    }

    for (const entry of staged) {
      options?.onBeforeRename?.(entry.name);
      renameSync(entry.tmp, entry.dest);
      entry.tmp = '';
      entry.committed = true;
    }
  } catch (err) {
    // Roll back committed destinations across all groups; track BOTH failed backup restores and unremoved new files (R2-02).
    const failedBackups: Array<{ bak: string; dest: string }> = [];
    const leftoverNewFiles: string[] = [];
    for (let i = staged.length - 1; i >= 0; i--) {
      const entry = staged[i]!;
      if (!entry.committed) continue;
      try {
        options?.onBeforeRollback?.(entry.name);
        if (entry.bak) {
          renameSync(entry.bak, entry.dest);
          entry.bak = '';
        } else if (!entry.existed) {
          unlinkSync(entry.dest);
        }
      } catch {
        if (entry.bak) {
          entry.preserveBak = true;
          failedBackups.push({ bak: entry.bak, dest: entry.dest });
        } else if (!entry.existed) {
          leftoverNewFiles.push(entry.dest);
        }
      }
    }
    if (failedBackups.length > 0 || leftoverNewFiles.length > 0) {
      const dirs = [...new Set(groups.map((g) => g.dirPath))];
      const parts: string[] = [];
      if (failedBackups.length > 0) {
        parts.push(`restore backup(s): ${failedBackups.map((p) => `${basename(p.bak)} -> ${basename(p.dest)}`).join(', ')}`);
      }
      if (leftoverNewFiles.length > 0) {
        parts.push(`remove new file(s): ${leftoverNewFiles.map((p) => basename(p)).join(', ')}`);
      }
      const baseMsg = err instanceof Error ? err.message : String(err);
      // Lead EVERY recovery line with basename + required action so long nested paths never truncate the backup identity at 300 chars (R3-14).
      const recoveryDetails = [
        ...failedBackups.map((p) => `Restore backup ${basename(p.bak)} -> ${basename(p.dest)} (dir: ${dirname(p.bak)})`),
        ...leftoverNewFiles.map((p) => `Remove newly created ${basename(p)} (dir: ${dirname(p)})`),
      ];
      throw new PublicationRecoveryError(
        `Rollback incomplete — ${parts.join('; ')} (dirs: ${dirs.join(', ')}; cause: ${baseMsg})`,
        recoveryDetails,
      );
    }
    throw err;
  } finally {
    for (const entry of staged) {
      if (entry.tmp) {
        try { unlinkSync(entry.tmp); } catch { /* ignore */ }
      }
      if (entry.bak && !entry.preserveBak) {
        try { unlinkSync(entry.bak); } catch { /* ignore */ }
      }
    }
  }
}

export function publishFilesAtomically(
  dirPath: string,
  expectedIdentity: DirIdentity,
  files: ReadonlyArray<{ name: string; content: string; mode?: number }>,
  options?: { onBeforeRename?: (name: string) => void; onBeforeRollback?: (name: string) => void },
): void {
  publishBatchAcrossDirs([{ dirPath, expectedIdentity, files }], options);
}

/** Acquire shared Trajectory publication locks across one or more directories in canonical path order (deadlock-free, R2-04). */
export function acquireDirLocks(dirPaths: readonly string[]): {
  identities: Map<string, DirIdentity>;
  release: (skipDir?: string) => void;
  releaseOne: (dirPath: string) => void;
} {
  const uniqueSorted = [...new Set(dirPaths)].sort(compareText);
  const identities = new Map<string, DirIdentity>();
  const releasers = new Map<string, () => void>();
  try {
    for (const dirPath of uniqueSorted) {
      mkdirSync(dirPath, { recursive: true, mode: 0o700 });
      const id = captureDirIdentity(dirPath);
      const rel = acquireDirLock(join(dirPath, TRAJECTORY_LOCK_FILENAME));
      try {
        assertDirIdentity(dirPath, id);
      } catch (err) {
        rel();
        throw err;
      }
      identities.set(dirPath, id);
      releasers.set(dirPath, rel);
    }
  } catch (err) {
    for (const dirPath of [...releasers.keys()].reverse()) {
      try { releasers.get(dirPath)?.(); } catch { /* ignore */ }
    }
    throw err;
  }
  const releaseOne = (dirPath: string): void => {
    const rel = releasers.get(dirPath);
    if (!rel) return;
    releasers.delete(dirPath);
    rel();
  };
  const release = (skipDir?: string): void => {
    for (const dirPath of [...releasers.keys()].reverse()) {
      if (skipDir !== undefined && dirPath === skipDir) continue;
      releaseOne(dirPath);
    }
  };
  return { identities, release, releaseOne };
}

/** Acquire the shared per-directory Trajectory publication lock for the duration of `fn` (R5-03). */
export function withDirLock<T>(dirPath: string, fn: (dirIdentity: DirIdentity) => T): T {
  const locks = acquireDirLocks([dirPath]);
  try {
    return fn(locks.identities.get(dirPath)!);
  } finally {
    locks.release();
  }
}

/**
 * Acquire a single-writer lockfile atomically via linkSync from a pre-populated claim file:
 * - Zero 0-byte startup race window (lockfile appears atomically with `${pid}:${token}\n`).
 * - Serializes confirmed-dead-PID recovery under a single-owner `.evict` guard (never unlinked by third parties,
 *   eliminating concurrent stale-recovery TOCTOU races; fails closed with explicit operator recovery instructions
 *   if a prior recovery process died mid-eviction, R4-04).
 * - Never treats empty/malformed/unreadable locks as stale (fail-closed).
 * - Verifies exact `${pid}:${token}\n` ownership before unlinking on release.
 */
export function acquireDirLock(lockPath: string): () => void {
  const token = randomBytes(8).toString('hex');
  const expectedContent = `${process.pid}:${token}\n`;
  const claimPath = `${lockPath}.claim.${process.pid}.${token}`;

  writeExclusiveFile(claimPath, expectedContent, 0o600);
  try {
    let acquired = false;
    try {
      linkSync(claimPath, lockPath);
      acquired = true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }

    if (!acquired) {
      let existingRaw: string | null;
      try {
        existingRaw = readRegularFileBounded(lockPath, MAX_LOCK_BYTES);
      } catch {
        throw new Error(`Unable to inspect existing output lock at ${lockPath}; refusing to overwrite.`);
      }
      if (existingRaw === null) {
        throw new Error(`Unable to inspect existing output lock at ${lockPath}; refusing to overwrite.`);
      }
      const m = LOCK_CONTENT_RE.exec(existingRaw);
      if (!m) {
        throw new Error(`Unrecognized output lock format at ${lockPath}; refusing to overwrite.`);
      }
      const ownerPid = Number(m[1]);
      if (ownerPid === process.pid || isProcessAlive(ownerPid)) {
        throw new Error(
          `Another Trajectory process (PID ${ownerPid}) holds ${lockPath}. Stop it, use another output path, or remove it if that PID is unrelated.`,
        );
      }

      // Confirmed dead owner: serialize recovery exclusively via linkSync onto `.evict` (never unlinked by another recoverer).
      const evictPath = `${lockPath}.evict`;
      let ownsEvict = false;
      try {
        try {
          linkSync(claimPath, evictPath);
          ownsEvict = true;
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
          let evictRaw: string | null;
          try {
            evictRaw = readRegularFileBounded(evictPath, MAX_LOCK_BYTES);
          } catch {
            throw new Error(`Concurrent lock recovery in progress at ${lockPath}.`);
          }
          if (evictRaw === null) {
            throw new Error(`Concurrent lock recovery in progress at ${lockPath}.`);
          }
          const em = LOCK_CONTENT_RE.exec(evictRaw);
          if (!em) {
            throw new Error(
              `Unrecognized lock recovery guard: remove ${evictPath} after confirming no trajectory process is active.`,
            );
          }
          const evictPid = Number(em[1]);
          if (evictPid === process.pid || isProcessAlive(evictPid)) {
            throw new Error(`Concurrent lock recovery in progress at ${lockPath} (PID ${evictPid}).`);
          }
          throw new Error(
            `Stale lock recovery guard (dead PID ${evictPid}): remove ${evictPath} after confirming no trajectory process is active.`,
          );
        }

        const recheck = readRegularFileBounded(lockPath, MAX_LOCK_BYTES);
        if (recheck !== existingRaw) {
          throw new Error(`Output lock ${lockPath} changed hands during recovery.`);
        }
        unlinkSync(lockPath);
        linkSync(claimPath, lockPath);
        acquired = true;
      } finally {
        if (ownsEvict) {
          try {
            if (readRegularFileBounded(evictPath, MAX_LOCK_BYTES) === expectedContent) {
              unlinkSync(evictPath);
            }
          } catch { /* ignore */ }
        }
      }
    }
  } finally {
    try { unlinkSync(claimPath); } catch { /* ignore */ }
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    try {
      if (readRegularFileBounded(lockPath, MAX_LOCK_BYTES) === expectedContent) {
        unlinkSync(lockPath);
      }
    } catch {
      // ignore if already removed
    }
  };
}

function canonicalizeStoredNote(entry: unknown, screener: Screener): FeedbackNote | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const e = entry as Record<string, unknown>;
  const keys = Object.keys(e);
  if (keys.length !== ALLOWED_NOTE_KEYS.length || !ALLOWED_NOTE_KEYS.every((k) => Object.hasOwn(e, k))) {
    return null;
  }
  const request = e['request'];
  const id = e['id'];
  const intent = e['intent'];
  const text = e['text'];
  const at = e['at'];
  if (
    typeof request !== 'string' ||
    !/^[a-f0-9]{32}$/.test(request) ||
    typeof id !== 'string' ||
    screener.id(id) !== id ||
    typeof intent !== 'string' ||
    !ALLOWED_INTENTS.has(intent as FeedbackNote['intent']) ||
    typeof text !== 'string' ||
    text.length < 1 ||
    text.length > 450 ||
    typeof at !== 'string' ||
    !CANONICAL_ISO_RE.test(at) ||
    !isStrictIsoTimestamp(at)
  ) {
    return null;
  }
  // Fail closed on stored secrets or un-normalized text so tampered secrets are never rewritten back to disk (R3-17).
  const screened = screener.prose(text);
  if (typeof screened !== 'string' || screened.length < 1 || screened.length > 450) {
    return null;
  }
  return {
    request,
    id,
    intent: intent as FeedbackNote['intent'],
    text: screened,
    at,
  };
}

function projectFeedbackFilename(projectId: string): string {
  const hash = /^[0-9a-f]{12,}$/.test(projectId)
    ? projectId.slice(0, 12)
    : createHash('sha256').update(projectId).digest('hex').slice(0, 12);
  return `feedback-notes-${hash}.json`;
}

export interface ServeOptions {
  html: string;
  outDir: string;
  validIds: ReadonlySet<string>;
  /** Stable project identity isolating feedback across projects sharing an output directory (R3-05). */
  projectId: string;
  host?: string;
  port?: number;
  /** Optional explicit per-session feedback API token (48 lowercase hex chars; generated if omitted). */
  token?: string;
  /** Optional explicit per-session origin-scoped page bootstrap token (48 lowercase hex chars; independent from API token). */
  pageToken?: string;
  /** Optional pre-acquired lock release handle (so CLI can acquire lock BEFORE writing output files). */
  releaseLock?: () => void;
  /** Optional pre-verified directory identity carried from CLI publication into the server (R4-05). */
  dirIdentity?: DirIdentity;
}

/**
 * Static zero-data, zero-cookie origin-scoped bootstrap shell (SEC-1, R4-01, S-1):
 * - Contains ZERO project names, items, tokens, or snapshot data.
 * - Stores the terminal-printed page token ONLY in origin-scoped `sessionStorage` (isolated strictly by scheme+host+port;
 *   never uses host-wide cookies so multiple loopback previews and unrelated localhost services never share credentials).
 * - Immediately strips `#auth=` from the address bar via `history.replaceState` before fetching `/app`.
 */
const BOOTSTRAP_SHELL_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Trajectory · Local Preview</title>
<style>body{font:15px/1.5 system-ui,-apple-system,sans-serif;max-width:600px;margin:48px auto;padding:0 20px;color:#182c30;background:#f6f7f4}h1{font-size:20px;margin:0 0 10px}p{color:#495d62;margin:0}@media(prefers-color-scheme:dark){body{background:#10181c;color:#e5eeec}p{color:#adbfbe}}</style>
</head>
<body>
<main id="boot"><h1>Loading Trajectory preview…</h1><p>Authenticating origin-scoped local session.</p></main>
<script>(function(){
var KEY='trajectory_page_token';
var HEX=/^[0-9a-f]{48}$/;
var rawHash=location.hash||'';
var tok=null;
var cleanHash=rawHash;
var hm=/^#auth=([0-9a-f]{48})(?:[&#](.*))?$/i.exec(rawHash);
if(hm){
  tok=hm[1].toLowerCase();
  cleanHash=hm[2]?(hm[2].startsWith('#')?hm[2]:'#'+hm[2]):'';
  try{history.replaceState(null,'',location.pathname+(location.search||'')+cleanHash);}catch(e){}
}
window.addEventListener('hashchange',function(){
  if(/^#auth=[0-9a-f]{48}/i.test(location.hash||''))location.reload();
});
if(tok&&HEX.test(tok)){try{sessionStorage.setItem(KEY,tok);}catch(e){}}
else{try{tok=sessionStorage.getItem(KEY);}catch(e){tok=null;}}
function deny(msg){
  var m=document.getElementById('boot');
  if(!m)return;
  m.innerHTML='<h1>401 Authentication required</h1><p></p>';
  m.querySelector('p').textContent=msg;
}
if(!tok||!HEX.test(tok)){
  deny('Open the tokenized loopback URL printed in your terminal to view this Trajectory preview.');
  return;
}
fetch('/app',{method:'GET',cache:'no-store',credentials:'omit',headers:{'X-Trajectory':'page-v1','X-Trajectory-Token':tok}})
  .then(function(r){
    if(r.status===401||r.status===403){
      try{sessionStorage.removeItem(KEY);}catch(e){}
      deny('Session token invalid or expired. Open the latest tokenized loopback URL printed in your terminal.');
      return null;
    }
    if(!r.ok){deny('Preview server returned status '+r.status+'.');return null;}
    return r.text();
  })
  .then(function(html){
    if(typeof html!=='string'||!html)return;
    document.open();
    document.write(html);
    document.close();
  })
  .catch(function(){deny('Could not reach the local Trajectory preview server.');});
})();</script>
</body>
</html>`;

export async function startLocalServer(
  options: ServeOptions,
): Promise<{ server: Server; url: string; authUrl: string; port: number; token: string; pageToken: string }> {
  const host = (options.host ?? '127.0.0.1').trim();
  let releaseLock: (() => void) | undefined = options.releaseLock;

  try {
    if (!isAllowedBindHost(host)) {
      throw new Error(
        `Refusing unsafe bind address (SEC-1): "${host}". Plain HTTP is restricted strictly to loopback (127.0.0.1, localhost, ::1).`,
      );
    }
    const sessionToken = options.token ?? generateSessionToken();
    const pageToken = options.pageToken ?? generateSessionToken();
    if (!TOKEN_HEX_RE.test(sessionToken) || !TOKEN_HEX_RE.test(pageToken)) {
      throw new Error('Invalid session token format (expected 48 lowercase hex characters).');
    }
    if (sessionToken === pageToken) {
      throw new Error('SEC-1 fail-closed: page bootstrap token and feedback API token must be distinct.');
    }
    if (!options.projectId || typeof options.projectId !== 'string') {
      throw new Error('ServeOptions.projectId is required.');
    }

    const urlHost = host.includes(':') ? `[${host}]` : host;
    const port = options.port ?? 0;
    mkdirSync(options.outDir, { recursive: true, mode: 0o700 });
    const dirIdentity = options.dirIdentity ?? captureDirIdentity(options.outDir);
    assertDirIdentity(options.outDir, dirIdentity);
    const lockFile = join(options.outDir, 'feedback-notes.lock');
    if (!releaseLock) {
      releaseLock = acquireDirLock(lockFile);
    }
    const notesFile = join(options.outDir, projectFeedbackFilename(options.projectId));
    const screener = createScreener();

    const loadNotes = (): FeedbackNote[] => {
      assertDirIdentity(options.outDir, dirIdentity);
      const raw = readRegularFileBounded(notesFile, MAX_STORE_BYTES);
      if (raw === null) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Corrupt feedback store: expected versioned envelope object');
      }
      const env = parsed as Record<string, unknown>;
      if (env['schema'] !== FEEDBACK_SCHEMA || env['projectId'] !== options.projectId || !Array.isArray(env['notes'])) {
        throw new Error('Corrupt or mismatched project feedback store envelope');
      }
      if (env['notes'].length > MAX_FEEDBACK_NOTES) {
        throw new Error('Corrupt feedback store: exceeds maximum entry count');
      }
      const out: FeedbackNote[] = [];
      const seenRequests = new Set<string>();
      for (const rawEntry of env['notes']) {
        const clean = canonicalizeStoredNote(rawEntry, screener);
        if (!clean || seenRequests.has(clean.request)) {
          throw new Error('Corrupt feedback store: invalid, unscreened, or duplicate note entry');
        }
        seenRequests.add(clean.request);
        out.push(clean);
      }
      return out;
    };

    let boundPort = port;
    const allowedHosts = new Set<string>();
    const refreshAllowedHosts = (): void => {
      allowedHosts.clear();
      allowedHosts.add(`${urlHost}:${boundPort}`.toLowerCase());
      if (host === '127.0.0.1' || host === '::1' || host.toLowerCase() === 'localhost') {
        allowedHosts.add(`localhost:${boundPort}`);
        allowedHosts.add(`127.0.0.1:${boundPort}`);
        allowedHosts.add(`[::1]:${boundPort}`);
        if (boundPort === 80) {
          allowedHosts.add('localhost');
          allowedHosts.add('127.0.0.1');
          allowedHosts.add('[::1]');
        }
      }
    };

    const server = createServer((req, res) => {
      req.on('error', () => {
        if (!res.writableEnded) res.destroy();
      });

      const sendJson = (status: number, body: unknown, extraHeaders?: Record<string, string>): void => {
        if (res.writableEnded) return;
        const bytes = Buffer.from(JSON.stringify(body));
        res.writeHead(status, {
          'Content-Type': 'application/json',
          'Content-Length': bytes.length,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
          ...extraHeaders,
        });
        res.end(bytes);
      };

      try {
        const reqHost = (req.headers.host ?? '').toLowerCase();
        if (!allowedHosts.has(reqHost)) {
          sendJson(403, { error: 'Host header refused' });
          return;
        }

        // SEC-1 browser Origin check: reject any present Origin that does not match this loopback host.
        const originHeader = req.headers.origin;
        if (typeof originHeader === 'string' && originHeader.length > 0) {
          if (originHeader.toLowerCase() !== `http://${reqHost}`) {
            sendJson(403, { error: 'Origin header refused' });
            return;
          }
        }

        let parsedUrl: URL;
        try {
          parsedUrl = new URL(req.url ?? '/', 'http://localhost');
        } catch {
          sendJson(400, { error: 'Malformed request URL' });
          return;
        }
        const pathname = parsedUrl.pathname;

        if (pathname === '/feedback') {
          if (req.headers['x-trajectory'] !== 'feedback-v1') {
            sendJson(403, { error: 'Missing X-Trajectory header' });
            return;
          }
          // SEC-1 explicit session/machine-client authentication on loopback API.
          if (!tokensEqual(req.headers['x-trajectory-token'], sessionToken)) {
            sendJson(401, { error: 'Missing or invalid X-Trajectory-Token' });
            return;
          }

          if (req.method === 'GET') {
            try {
              const all = loadNotes();
              const safe = all.filter((n) => options.validIds.has(n.id));
              sendJson(200, safe);
            } catch {
              sendJson(500, { error: 'Feedback store unreadable; refusing to reset' });
            }
            return;
          }
          if (req.method === 'POST') {
            const mediaType = String(req.headers['content-type'] ?? '').split(';', 1)[0]!.trim().toLowerCase();
            if (mediaType !== 'application/json') {
              sendJson(415, { error: 'Expected Content-Type: application/json' });
              return;
            }
            const chunks: Buffer[] = [];
            let size = 0;
            let oversize = false;
            req.on('data', (chunk: Buffer) => {
              if (oversize) return;
              size += chunk.length;
              if (size > 4096) {
                oversize = true;
                sendJson(413, { error: 'Payload too large' }, { Connection: 'close' });
                req.destroy();
                return;
              }
              chunks.push(chunk);
            });
            req.on('end', () => {
              if (oversize || res.writableEnded) return;
              let payload: Record<string, unknown>;
              try {
                const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                  sendJson(400, { error: 'Expected JSON object' });
                  return;
                }
                payload = parsed as Record<string, unknown>;
              } catch {
                sendJson(400, { error: 'Malformed JSON' });
                return;
              }
              const id = payload['id'];
              const intent = payload['intent'];
              const request = payload['request'];
              const rawText = payload['text'];
              if (
                typeof id !== 'string' ||
                typeof intent !== 'string' ||
                typeof request !== 'string' ||
                typeof rawText !== 'string'
              ) {
                sendJson(400, { error: 'Invalid feedback payload types' });
                return;
              }
              const trimmed = rawText.trim();
              if (
                !options.validIds.has(id) ||
                screener.id(id) !== id ||
                !ALLOWED_INTENTS.has(intent as FeedbackNote['intent']) ||
                !/^[a-f0-9]{32}$/.test(request) ||
                trimmed.length < 1 ||
                trimmed.length > 450
              ) {
                sendJson(400, { error: 'Invalid feedback payload' });
                return;
              }
              const screened = screener.prose(trimmed);
              if (screened === null || !screened) {
                sendJson(422, { error: 'Note withheld by SEC-5 screening' });
                return;
              }
              // Check length AFTER normalization (e.g., tab -> 2 spaces expansion) so writes never violate reader bounds (R3-01).
              if (screened.length > 450) {
                sendJson(400, { error: 'Feedback text exceeds 450 characters after normalization' });
                return;
              }
              let existing: FeedbackNote[];
              try {
                existing = loadNotes();
              } catch {
                sendJson(500, { error: 'Feedback store unreadable; refusing to overwrite' });
                return;
              }
              const dup = existing.find((n) => n.request === request);
              if (dup) {
                if (dup.id === id && dup.intent === intent && dup.text === screened) {
                  sendJson(200, dup);
                } else {
                  sendJson(409, { error: 'Idempotency key reused with different feedback payload' });
                }
                return;
              }
              if (existing.length >= MAX_FEEDBACK_NOTES) {
                sendJson(507, { error: `Feedback store limit (${MAX_FEEDBACK_NOTES} notes) reached` });
                return;
              }
              const note: FeedbackNote = {
                request,
                id,
                intent: intent as FeedbackNote['intent'],
                text: screened,
                at: new Date().toISOString(),
              };
              const nextEnvelope: FeedbackStoreEnvelope = {
                schema: FEEDBACK_SCHEMA,
                projectId: options.projectId,
                notes: [note, ...existing],
              };
              const nextJson = JSON.stringify(nextEnvelope, null, 2);
              // Enforce serialized byte bound BEFORE writing so multi-byte UTF-8 notes can never brick loadNotes() (R3-01).
              if (Buffer.byteLength(nextJson, 'utf8') > MAX_STORE_BYTES) {
                sendJson(507, { error: `Feedback store byte limit (${MAX_STORE_BYTES} bytes) reached` });
                return;
              }
              try {
                assertDirIdentity(options.outDir, dirIdentity);
                assertOutsideAnyGitRepo(options.outDir);
                writeFileAtomic(notesFile, nextJson, 0o600);
              } catch {
                sendJson(500, { error: 'Failed to persist feedback note; existing notes preserved' });
                return;
              }
              sendJson(200, note);
            });
            return;
          }
          sendJson(405, { error: 'Method not allowed' });
          return;
        }

        if (req.method === 'GET' && pathname === '/app') {
          // SEC-1 origin-isolated authenticated document endpoint: Host + Origin already checked above; requires custom header + pageToken (R4-01).
          if (req.headers['x-trajectory'] !== 'page-v1') {
            sendJson(403, { error: 'Missing required X-Trajectory header' });
            return;
          }
          if (!tokensEqual(req.headers['x-trajectory-token'], pageToken)) {
            sendJson(401, { error: 'Missing or invalid page session token' });
            return;
          }
          const bytes = Buffer.from(options.html, 'utf8');
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': bytes.length,
            'Cache-Control': 'private, no-store',
            'X-Frame-Options': 'DENY',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
            'Content-Security-Policy':
              "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
          });
          res.end(bytes);
          return;
        }

        if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
          // Static zero-data, zero-cookie origin-scoped bootstrap shell (contains ZERO project data or tokens, R4-01).
          const bytes = Buffer.from(BOOTSTRAP_SHELL_HTML, 'utf8');
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': bytes.length,
            'Cache-Control': 'no-store',
            'X-Frame-Options': 'DENY',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
            'Content-Security-Policy':
              "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
          });
          res.end(bytes);
          return;
        }

        sendJson(404, { error: 'Not found' });
      } catch {
        sendJson(500, { error: 'Internal server error' });
      }
    });

    server.requestTimeout = 10_000;
    server.headersTimeout = 5_000;
    const finalRelease = releaseLock;
    server.once('close', finalRelease);

    return await new Promise((resolve, reject) => {
      const onListenError = (err: Error) => {
        finalRelease();
        reject(err);
      };
      server.once('error', onListenError);
      server.listen(port, host, () => {
        // Detach startup lock-releasing error listener once listening so transient post-listen errors keep lock until close (Neon F-07).
        server.off('error', onListenError);
        server.on('error', () => { /* keep directory lock held until server closes */ });
        const addr = server.address();
        if (!addr || typeof addr !== 'object' || !isLoopbackAddress(addr.address)) {
          server.close(() => {
            reject(
              new Error(
                `SEC-1 fail-closed: bound socket resolved to non-loopback address (${typeof addr === 'object' && addr ? addr.address : 'unknown'}).`,
              ),
            );
          });
          return;
        }
        boundPort = addr.port;
        refreshAllowedHosts();
        const baseUrl = `http://${urlHost}:${boundPort}/`;
        resolve({
          server,
          port: boundPort,
          url: baseUrl,
          authUrl: `${baseUrl}#auth=${pageToken}`,
          token: sessionToken,
          pageToken,
        });
      });
    });
  } catch (err) {
    releaseLock?.();
    throw err;
  }
}
