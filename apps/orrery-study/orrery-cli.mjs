#!/usr/bin/env node
/**
 * Orrery One-Shot & Per-Codebase Live-Service CLI (`REQ-orrery-map-surface-016`):
 *   - `orrery <repoPath>` / `orrery open <repoPath> [--out <dir>] [--home <dir>] [--slug <slug>] [--port <port>] [--bind loopback|tailnet] [--dev-no-auth] [--classifier <path>] [--max-commits <N>] [--no-timelapse] [--no-serve]`
 *   - `orrery init <repoPath> [--out <dir>] [--home <dir>] [--slug <slug>] [--port <port>] [--classifier <path>] [--hostname <host>] [--max-commits <N>] [--no-timelapse] [--force]`
 *   - `orrery refresh <instanceDir|repoPath> [--home <dir>] [--notify-url <url>] [--token-file <path>] [--max-commits <N>] [--force]`
 *   - `orrery serve <instanceDir|repoPath> [--home <dir>] [--port <port>] [--bind <loopback|tailnet|ip>] [--dev-no-auth]`
 *   - `orrery pr <instanceDir|repoPath> --base <ref> --head <ref> [--lcov <path>] [--title <title>] [--number <n>] [--url <url>] [--notify-url <url>] [--token-file <path>] [--out <path>]`
 *   - `orrery list [--home <dir>]`
 *   - `orrery status <instanceDir|repoPath> [--home <dir>]`
 *
 * Strictly obeys:
 *   - SEC-3: zero execution of observed repository code/hooks/tests
 *   - SEC-4: zero writes inside the target repository (realpath + dangling-symlink containment check)
 *   - SEC-5: fail-closed screening on snapshots, timelapse, classifiers, refinement prompts, and credential-free .mcp.json
 *   - SEC-1 / D19: strict authenticated loopback default; explicit opt-in dev mode; non-deployed Envoy+Authentik template
 */
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyDeterministicClassifier,
  bootstrapDeterministicClassifier,
  buildClassifierRefinementPrompt,
  buildInstanceMcpConfig,
  buildK3sEnvoyAuthentikManifest,
  compilePullRequestDiff,
  DEFAULT_MIN_CLASSIFICATION_BAR,
  deriveInstanceSlug,
  INSTANCE_MANIFEST_SCHEMA,
  ISOLATED_GIT_CONFIG_ARGS,
  isTailnetCgnatIpv4,
  projectCity,
  resolveDefaultOrreryHome,
  resolveManagedInstanceLocation,
  revisionsEqualExact,
  revisionsMatchStrict,
  safeBoundaryEcho,
  sanitizePullRequestInput,
  sha256Hex,
  validateDomainClassifierSpec,
  validateLoopbackOrTailnetUrl,
} from '../../packages/orrery-core/dist/index.js';
import { closeOnSignal, CREDENTIAL_FILE_NAME } from '../../packages/http-host/dist/index.js';
import { createConsolidatedOrreryDaemon } from '../syzygy/dist/orrery/surface.js';
import { observeGitPullRequest } from '../syzygy/dist/orrery/pr-observer.js';
import {
  assertConfinedInsideInstanceDir,
  assertOutsideGitWorkTree,
  inspectGitWorkTree,
  normalizeNotifyUrl,
  SANITIZED_GIT_ENV,
  verifyGitRepoHead,
} from './lib/path-guards.mjs';
import { inspectShallowBoundary, OBSERVATION_POLICY_VERSION } from './lib/git-incremental.mjs';
import { gitText as sharedGitText } from './lib/observer-common.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OBSERVE_SCRIPT = resolve(__dirname, 'observe.mjs');
const OBSERVE_TIMELAPSE_SCRIPT = resolve(__dirname, 'observe-timelapse.mjs');
const MCP_SERVER_SCRIPT = resolve(__dirname, 'mcp-server.mjs');

const KNOWN_SUBCOMMANDS = new Set(['open', 'init', 'refresh', 'serve', 'pr', 'list', 'status', 'help']);

function computeClassifierDigest(spec) {
  const checked = validateDomainClassifierSpec(spec);
  return sha256Hex(JSON.stringify(checked.ok ? checked.spec : spec));
}

function writeFileAtomic(targetPath, content) {
  mkdirSync(dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}`;
  try {
    writeFileSync(tmpPath, content, 'utf8');
    renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      rmSync(tmpPath, { force: true });
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }
}

/**
 * Atomically mirror an immutable generation file to a top-level convenience path via
 * atomic copy + rename (NEVER hardlink, so editing a convenience file cannot corrupt
 * an immutable generation; `Codex E4`, `Claude S4`).
 */
function syncConveniencePointerAtomic(sourceGenPath, topLevelPath, { strict = false } = {}) {
  const tmpCopy = `${topLevelPath}.ptr.${process.pid}.${randomBytes(4).toString('hex')}`;
  try {
    copyFileSync(sourceGenPath, tmpCopy);
    renameSync(tmpCopy, topLevelPath);
  } catch (err) {
    try { rmSync(tmpCopy, { force: true }); } catch { /* ignore */ }
    if (strict) throw err;
  }
}

/**
 * Computes raw SHA-256 strictly, distinguishing missing files (`exists: false`) from unreadable
 * files (throws on EACCES/IO error so an unreadable user-edited `classifier.json` is NEVER
 * treated as missing and overwritten during crash recovery; `Claude`, `Codex M2`).
 */
function rawFileSha256Strict(filePath) {
  if (!filePath || !existsSync(filePath)) return { exists: false, digest: null };
  return {
    exists: true,
    digest: createHash('sha256').update(readFileSync(filePath)).digest('hex'),
  };
}

/**
 * Completes any interrupted post-commit publication transaction recorded by `pendingPublication`
 * (or legacy `pendingClassifierMirror: true`) (`Codex M2 + Simpl #6`, `Claude`):
 * - Refuses clearing if `committedClassifierPath` / `classifierMirror.src` is missing OR if its current
 *   bytes no longer match `targetRawDigest`.
 * - Preserves post-crash user edits to editable `classifier.json` AND throws on permission/read errors
 *   rather than treating unreadable files as missing.
 * - Replays ALL staged ancillary copies (`.mcp.json`, `k3s-envoy-authentik.yaml`, refinement prompt) and
 *   pending removes before clearing the journal atomically!
 */
function recoverPendingPublication(instanceDir, manifestPath, manifest) {
  if (!manifest) return manifest;
  const hasNewJournal = Boolean(manifest.pendingPublication && typeof manifest.pendingPublication === 'object');
  const hasLegacyJournal = manifest.pendingClassifierMirror === true;
  if (!hasNewJournal && !hasLegacyJournal) return manifest;

  const journal = hasNewJournal
    ? manifest.pendingPublication
    : {
        classifierMirror: {
          src: manifest.committedClassifierPath || null,
          dst: manifest.classifierPath || null,
          prevRawDigest: manifest.pendingClassifierPrevRawDigest,
          targetRawDigest: manifest.pendingClassifierTargetRawDigest ?? null,
        },
        copies: [],
        removes: [],
      };

  // Validate complete current journal schema before performing any operation (`Codex R5 F14`):
  // refuse malformed collection types or missing copy digests instead of silently clearing the journal!
  const HEX_SHA256_RE = /^[0-9a-f]{64}$/iu;
  if (hasNewJournal) {
    if (!Array.isArray(journal.copies) || !Array.isArray(journal.removes)) {
      throw new Error('orrery recovery refused: malformed pendingPublication journal (copies and removes must be arrays).');
    }
    for (const cp of journal.copies) {
      if (
        !cp ||
        typeof cp !== 'object' ||
        typeof cp.src !== 'string' ||
        !cp.src.trim() ||
        typeof cp.dst !== 'string' ||
        !cp.dst.trim() ||
        typeof cp.targetRawDigest !== 'string' ||
        !HEX_SHA256_RE.test(cp.targetRawDigest)
      ) {
        throw new Error(
          'orrery recovery refused: malformed pendingPublication copy entry (src, dst, and SHA-256 targetRawDigest are required).',
        );
      }
    }
    for (const rmRel of journal.removes) {
      if (typeof rmRel !== 'string' || !rmRel.trim()) {
        throw new Error('orrery recovery refused: malformed pendingPublication remove entry.');
      }
    }
    if (journal.classifierMirror !== undefined && journal.classifierMirror !== null) {
      const cm = journal.classifierMirror;
      if (
        typeof cm !== 'object' ||
        typeof cm.src !== 'string' ||
        !cm.src.trim() ||
        typeof cm.dst !== 'string' ||
        !cm.dst.trim() ||
        typeof cm.targetRawDigest !== 'string' ||
        !HEX_SHA256_RE.test(cm.targetRawDigest)
      ) {
        throw new Error(
          'orrery recovery refused: malformed pendingPublication classifierMirror entry (src, dst, and SHA-256 targetRawDigest are required).',
        );
      }
    }
  }

  if (journal.classifierMirror) {
    const cm = journal.classifierMirror;
    if (!cm.src || !cm.dst) {
      throw new Error(
        'orrery recovery refused: pending classifier mirror is missing committedClassifierPath or classifierPath.',
      );
    }
    const srcCls = assertConfinedInsideInstanceDir(instanceDir, cm.src, 'committedClassifierPath');
    const dstCls = assertConfinedInsideInstanceDir(instanceDir, cm.dst, 'classifierPath');
    if (!existsSync(srcCls)) {
      throw new Error(
        `orrery recovery refused: committedClassifierPath "${cm.src}" is missing while publication recovery is pending.`,
      );
    }
    const srcInfo = rawFileSha256Strict(srcCls);
    if (typeof cm.targetRawDigest === 'string' && cm.targetRawDigest && srcInfo.digest !== cm.targetRawDigest) {
      throw new Error(
        `orrery recovery refused: committedClassifierPath "${cm.src}" digest changed before recovery completed.`,
      );
    }
    const targetRawDigest = cm.targetRawDigest || srcInfo.digest;
    const dstInfo = rawFileSha256Strict(dstCls);
    const hasPrevDigest = typeof cm.prevRawDigest === 'string' || cm.prevRawDigest === null;
    const shouldMirror =
      !dstInfo.exists ||
      (hasPrevDigest
        ? dstInfo.digest === cm.prevRawDigest
        : dstInfo.digest !== targetRawDigest && statSync(dstCls).mtimeMs <= statSync(srcCls).mtimeMs);
    if (shouldMirror && dstInfo.digest !== targetRawDigest) {
      syncConveniencePointerAtomic(srcCls, dstCls, { strict: true });
    }
  }

  for (const cp of journal.copies) {
    const srcAbs = assertConfinedInsideInstanceDir(instanceDir, cp.src, 'pendingPublication.copy.src');
    const dstAbs = assertConfinedInsideInstanceDir(instanceDir, cp.dst, 'pendingPublication.copy.dst');
    if (!existsSync(srcAbs)) {
      throw new Error(`orrery recovery refused: staged publication file "${cp.src}" is missing on disk.`);
    }
    const actualSrc = rawFileSha256Strict(srcAbs).digest;
    if (actualSrc !== cp.targetRawDigest) {
      throw new Error(`orrery recovery refused: staged publication file "${cp.src}" digest mismatch.`);
    }
    syncConveniencePointerAtomic(srcAbs, dstAbs, { strict: true });
  }

  for (const rmRel of journal.removes) {
    const rmAbs = assertConfinedInsideInstanceDir(instanceDir, rmRel, 'pendingPublication.remove');
    rmSync(rmAbs, { force: true });
  }

  const {
    pendingPublication: _clearedPub,
    pendingClassifierMirror: _cleared,
    pendingClassifierPrevRawDigest: _clearedPrev,
    pendingClassifierTargetRawDigest: _clearedTarget,
    ...rest
  } = manifest;
  writeFileAtomic(manifestPath, `${JSON.stringify(rest, null, 2)}\n`);
  return rest;
}

function extractGenIdFromRelPath(relPath) {
  const m = /^\.orrery-state\/generations\/([^/]+)\//u.exec(String(relPath || ''));
  return m ? m[1] : null;
}

function createGenerationStage(instanceDir) {
  const genId = `gen-${Date.now()}-${process.pid}-${randomBytes(4).toString('hex')}`;
  const relDir = `.orrery-state/generations/${genId}`;
  assertConfinedInsideInstanceDir(instanceDir, '.orrery-state/generations', 'generationsDir');
  const absDir = assertConfinedInsideInstanceDir(instanceDir, relDir, 'generationStageDir');
  mkdirSync(absDir, { recursive: true });
  return {
    genId,
    relDir,
    absDir,
    snapRel: `${relDir}/snapshot.json`,
    snapAbs: resolve(absDir, 'snapshot.json'),
    tlRel: `${relDir}/timelapse.json`,
    tlAbs: resolve(absDir, 'timelapse.json'),
    snapCacheAbs: resolve(absDir, 'snap-cache.json'),
    tlCacheAbs: resolve(absDir, 'tl-cache.json'),
    clsRel: `${relDir}/classifier.json`,
    clsAbs: resolve(absDir, 'classifier.json'),
  };
}

function formatUrlHost(h) {
  return h.includes(':') && !h.startsWith('[') ? `[${h}]` : h;
}

function bindFlagMatchesLiveHost(rawBind, liveHost) {
  const b = String(rawBind || '').trim().toLowerCase();
  const h = String(liveHost || '').trim().toLowerCase();
  if (!b) return true;
  if (b === 'loopback' || b === 'localhost' || b === '127.0.0.1' || b === '::1') {
    return h === '127.0.0.1' || h === '::1' || h === 'localhost';
  }
  if (b === 'tailnet') {
    return isTailnetCgnatIpv4(h);
  }
  return b === h;
}

function assertNoRunningFlagConflict(flags, listener, existingOrigin, instanceDir) {
  if (flags.has('port')) {
    const reqPort = parseStrictPort(flags.get('port'));
    if (reqPort !== 0 && reqPort !== listener.port) {
      throw new Error(
        `orrery open refused: ${listener.instanceName || instanceDir} is already serving at ${existingOrigin}/ (PID ${listener.pid}), which conflicts with requested --port ${reqPort}. Stop the existing server first.`,
      );
    }
  }
  if (typeof flags.get('bind') === 'string' && flags.get('bind').trim()) {
    const reqBind = flags.get('bind').trim();
    if (!bindFlagMatchesLiveHost(reqBind, listener.host)) {
      throw new Error(
        `orrery open refused: ${listener.instanceName || instanceDir} is already serving at ${existingOrigin}/ (PID ${listener.pid}), which conflicts with requested --bind ${reqBind}. Stop the existing server first.`,
      );
    }
  }
  // Reject BOTH directions of `--dev-no-auth` mismatch against an already-running listener (`agy R5 M-1`, `agy R2-1 M-6`, `Claude R2-1`):
  // plain authenticated `orrery <repo>` must NEVER silently reuse an unauthenticated `--dev-no-auth` daemon.
  if (typeof listener.devNoAuth === 'boolean') {
    const envDev = (process.env.ORRERY_DEV_NO_AUTH || '').trim().toLowerCase();
    const reqDev = flags.get('dev-no-auth') === true || envDev === '1' || envDev === 'true';
    if (reqDev && listener.devNoAuth === false) {
      throw new Error(
        `orrery open refused: ${listener.instanceName || instanceDir} is already serving in authenticated mode at ${existingOrigin}/ (PID ${listener.pid}), which conflicts with --dev-no-auth. Stop the existing server first.`,
      );
    }
    if (!reqDev && listener.devNoAuth === true) {
      throw new Error(
        `orrery open refused: ${listener.instanceName || instanceDir} is already serving in unauthenticated --dev-no-auth mode at ${existingOrigin}/ (PID ${listener.pid}), which conflicts with authenticated default. Stop the existing server first or pass --dev-no-auth explicitly.`,
      );
    }
  }
}

/**
 * Single unified atomic generation publisher shared by `runInit` and `runRefresh`
 * (`Codex S5`, `Codex R5 E1 / M4`, `Claude R5 B1`):
 * - Marks `onManifestCommitted()` IMMEDIATELY after atomic `orrery.instance.json` rename so
 *   a subsequent notification error can NEVER delete an already-published generation!
 * - Re-discovers a verified live listener AFTER manifest publication when no explicit `--notify-url`
 *   was given, closing the concurrent `serve`/`refresh` missed-notification window (`Codex R5 M4`).
 * - Prunes older generations ONLY AFTER notification while retaining `[activeGenId, prevGenId]`.
 */
async function publishCommittedGeneration({
  instanceDir,
  manifestPath,
  manifestPayload,
  stage,
  wantTimelapse,
  prevGenId,
  syncClassifierToPath = null,
  postCommitWrites = [],
  postCommitRemoves = [],
  explicitNotifyUrl = null,
  notifyUrl,
  tokenFile,
  notifyPayload,
  notifyOpts,
  onManifestCommitted,
}) {
  const needsClassifierMirror = Boolean(syncClassifierToPath && existsSync(stage.clsAbs));
  // Stage ALL post-commit top-level copies (including `snapshot.json` and `timelapse.json` convenience copies
  // plus ancillary files) inside `.orrery-state/generations/<genId>/` BEFORE writing the manifest so crash
  // recovery replays EVERY published file cleanly (`Codex R5 F14`, `Claude R5 Simpl #6`)!
  const stagedCopies = [];
  if (existsSync(stage.snapAbs)) {
    stagedCopies.push({
      src: stage.snapRel,
      dst: 'snapshot.json',
      targetRawDigest: rawFileSha256Strict(stage.snapAbs).digest,
    });
  }
  const stagedRemoves = postCommitRemoves.filter((r) => typeof r === 'string' && r.length > 0);
  if (wantTimelapse && existsSync(stage.tlAbs)) {
    stagedCopies.push({
      src: stage.tlRel,
      dst: 'timelapse.json',
      targetRawDigest: rawFileSha256Strict(stage.tlAbs).digest,
    });
  } else {
    if (!stagedRemoves.includes('timelapse.json')) stagedRemoves.push('timelapse.json');
  }
  let stageIdx = 0;
  for (const w of postCommitWrites) {
    if (!w?.dstRel || typeof w.content !== 'string') continue;
    stageIdx += 1;
    const srcRel = `${stage.relDir}/post-${stageIdx}.staged`;
    const srcAbs = assertConfinedInsideInstanceDir(instanceDir, srcRel, 'stagedPostCommitWrite');
    writeFileAtomic(srcAbs, w.content);
    stagedCopies.push({
      src: srcRel,
      dst: w.dstRel,
      targetRawDigest: rawFileSha256Strict(srcAbs).digest,
    });
  }
  const hasPendingPublication = needsClassifierMirror || stagedCopies.length > 0 || stagedRemoves.length > 0;
  const pendingPublication = hasPendingPublication
    ? {
        ...(needsClassifierMirror
          ? {
              classifierMirror: {
                src: stage.clsRel,
                dst: manifestPayload.classifierPath || 'classifier.json',
                prevRawDigest: rawFileSha256Strict(syncClassifierToPath).digest,
                targetRawDigest: rawFileSha256Strict(stage.clsAbs).digest,
              },
            }
          : {}),
        copies: stagedCopies,
        removes: stagedRemoves,
      }
    : null;
  const initialManifest = pendingPublication
    ? {
        ...manifestPayload,
        pendingPublication,
      }
    : manifestPayload;
  writeFileAtomic(manifestPath, `${JSON.stringify(initialManifest, null, 2)}\n`);
  onManifestCommitted?.();
  if (pendingPublication) {
    recoverPendingPublication(instanceDir, manifestPath, initialManifest);
  }
  // Re-discover any live listener that completed startup while observation ran (`Codex R5 M4`)!
  let effectiveNotifyUrl = notifyUrl;
  let effectiveNotifyOpts = notifyOpts;
  if (!explicitNotifyUrl) {
    const postPublishHint = readListeningHint(instanceDir);
    if (postPublishHint && postPublishHint.pid !== process.pid) {
      effectiveNotifyUrl = `http://${formatUrlHost(postPublishHint.host)}:${postPublishHint.port}/api/instances/refresh-notify`;
      effectiveNotifyOpts = {
        ...notifyOpts,
        verifyLiveness: true,
        expectedDaemonNonce: postPublishHint.daemonNonce,
      };
    }
  }
  const notifyRes = effectiveNotifyUrl
    ? await notifyRunningInstance(effectiveNotifyUrl, tokenFile, notifyPayload, effectiveNotifyOpts)
    : { notifyStatus: 'server-offline', notifyHttpStatus: null };
  pruneOldGenerations(instanceDir, [stage.genId, prevGenId]);
  return notifyRes;
}

/**
 * Collects generation IDs currently pinned by live `orrery serve` startup processes
 * (pruning dead-PID pins) so rapid double-refresh never deletes a generation while serve opens it (`agy R2-1 M-6`).
 */
function readLiveServePinnedGenIds(instanceDir) {
  const pinned = [];
  let pinsRoot;
  try {
    pinsRoot = assertConfinedInsideInstanceDir(instanceDir, '.orrery-state/serve-pins', 'servePinsDir');
  } catch {
    return pinned;
  }
  if (!existsSync(pinsRoot)) return pinned;
  try {
    for (const entry of readdirSync(pinsRoot)) {
      if (!entry.endsWith('.json')) continue;
      const p = resolve(pinsRoot, entry);
      try {
        const parsed = JSON.parse(readFileSync(p, 'utf8'));
        const pid = Number(parsed?.pid);
        if (Number.isInteger(pid) && isPidAlive(pid)) {
          if (Array.isArray(parsed?.genIds)) {
            for (const gid of parsed.genIds) {
              if (typeof gid === 'string' && gid.trim()) pinned.push(gid.trim());
            }
          }
        } else {
          rmSync(p, { force: true });
        }
      } catch {
        try { rmSync(p, { force: true }); } catch { /* ignore */ }
      }
    }
  } catch {
    // ignore
  }
  return pinned;
}

/**
 * Retains the active generation, the immediately prior committed generation, AND any generation
 * pinned by a live `orrery serve` startup read so concurrent readers never hit ENOENT (`Codex E4`, `agy M-3 / R2-1 M-6`).
 */
function pruneOldGenerations(instanceDir, keepGenIds) {
  let gensRoot;
  try {
    gensRoot = assertConfinedInsideInstanceDir(instanceDir, '.orrery-state/generations', 'generationsDir');
  } catch {
    return;
  }
  if (!existsSync(gensRoot)) return;
  const keepSet = new Set([
    ...(Array.isArray(keepGenIds) ? keepGenIds : [keepGenIds]),
    ...readLiveServePinnedGenIds(instanceDir),
  ].filter(Boolean));
  try {
    for (const entry of readdirSync(gensRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || keepSet.has(entry.name)) continue;
      try {
        const target = assertConfinedInsideInstanceDir(instanceDir, `.orrery-state/generations/${entry.name}`, 'generationPruneDir');
        rmSync(target, { recursive: true, force: true });
      } catch {
        // best-effort cleanup
      }
    }
  } catch {
    // ignore
  }
}

function formatCoverageSummary(coverage, includeMinBar = false) {
  const applicable = coverage.applicable !== false;
  return {
    applicable,
    classifiedCodeFiles: coverage.classifiedCodeFiles,
    totalCodeFiles: coverage.totalCodeFiles,
    coveragePercent: applicable ? Number((coverage.coverageRatio * 100).toFixed(1)) : null,
    ...(includeMinBar ? { minBarPercent: Number((coverage.minBar * 100).toFixed(0)) } : {}),
    meetsBar: coverage.meetsBar,
  };
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

/**
 * Token-owned exclusive lock (`Codex E5`, `Claude A3`):
 * - Serializes stale-lock reclamation behind an atomic `.reclaim` mutex (`O_CREAT|O_EXCL`)
 *   and re-checks staleness INSIDE that mutex so two contenders racing on one stale lock
 *   can NEVER displace a newly acquired live lock.
 * - Releases only when the lock file still holds this caller's unique token.
 */
function acquireNamedLock(instanceDir, lockFilename, busyContext = 'init/refresh') {
  mkdirSync(instanceDir, { recursive: true });
  const lockPath = resolve(instanceDir, lockFilename);
  const reclaimPath = `${lockPath}.reclaim`;
  const token = `${process.pid}:${randomBytes(8).toString('hex')}`;

  const inspectLock = () => {
    let holderPid = null;
    let isStale = false;
    try {
      const raw = readFileSync(lockPath, 'utf8').trim();
      const parsed = JSON.parse(raw);
      if (Number.isInteger(parsed?.pid)) {
        holderPid = parsed.pid;
        if (!isPidAlive(holderPid)) isStale = true;
      } else {
        const st = statSync(lockPath);
        if (Date.now() - st.mtimeMs > 5000) isStale = true;
      }
    } catch (err) {
      if (err?.code === 'ENOENT') return { holderPid: null, isStale: false, missing: true };
      try {
        const st = statSync(lockPath);
        if (Date.now() - st.mtimeMs > 5000) isStale = true;
      } catch {
        return { holderPid: null, isStale: false, missing: true };
      }
    }
    return { holderPid, isStale, missing: false };
  };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const fd = openSync(lockPath, 'wx', 0o600);
      try {
        writeFileSync(fd, `${JSON.stringify({ pid: process.pid, token, acquiredAt: new Date().toISOString() })}\n`, 'utf8');
      } finally {
        closeSync(fd);
      }
      return { lockPath, token };
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err;
      const state = inspectLock();
      if (state.missing) continue;
      if (state.isStale && attempt < 2) {
        let reclaimFd = null;
        try {
          reclaimFd = openSync(reclaimPath, 'wx', 0o600);
          // Re-verify staleness INSIDE exclusive reclaim mutex so a newly acquired live lock is NEVER evicted!
          const recheck = inspectLock();
          if (recheck.isStale) {
            rmSync(lockPath, { force: true });
          }
        } catch (rErr) {
          if (rErr?.code === 'EEXIST') {
            try {
              const st = statSync(reclaimPath);
              if (Date.now() - st.mtimeMs > 10_000) rmSync(reclaimPath, { force: true });
            } catch { /* ignore */ }
          }
        } finally {
          if (reclaimFd !== null) {
            try { closeSync(reclaimFd); } catch { /* ignore */ }
            try { rmSync(reclaimPath, { force: true }); } catch { /* ignore */ }
          }
        }
        continue;
      }
      const busyErr = new Error(
        `Instance lock busy (${lockPath}${state.holderPid ? `, held by PID ${state.holderPid}` : ''}). Wait for the active orrery ${busyContext} to complete.`,
      );
      busyErr.code = 'ORRERY_LOCK_BUSY';
      throw busyErr;
    }
  }
  const busyFallbackErr = new Error(`Unable to acquire instance lock at ${lockPath}`);
  busyFallbackErr.code = 'ORRERY_LOCK_BUSY';
  throw busyFallbackErr;
}

function acquireInstanceLock(instanceDir) {
  return acquireNamedLock(instanceDir, '.orrery.lock', 'init/refresh');
}

async function acquireInstanceLockWithWait(instanceDir, maxWaitMs = 3_000) {
  const deadline = Date.now() + maxWaitMs;
  while (true) {
    try {
      return acquireInstanceLock(instanceDir);
    } catch (err) {
      // Retry ONLY lock-contention errors; immediately surface permanent filesystem errors (`Codex R5`)!
      if (err?.code !== 'ORRERY_LOCK_BUSY' || Date.now() >= deadline) throw err;
      await new Promise((r) => setTimeout(r, 50));
    }
  }
}

function releaseInstanceLock(lockHandle) {
  if (!lockHandle?.lockPath) return;
  try {
    const raw = readFileSync(lockHandle.lockPath, 'utf8').trim();
    const parsed = JSON.parse(raw);
    if (parsed?.token !== lockHandle.token) return;
    rmSync(lockHandle.lockPath, { force: true });
  } catch {
    // best-effort unlock
  }
}

const BOOLEAN_FLAGS = new Set([
  'force',
  'no-timelapse',
  'no-serve',
  'dev-no-auth',
  'help',
  'version',
  'json',
]);

const VALUE_FLAGS = new Set([
  'out',
  'home',
  'slug',
  'port',
  'classifier',
  'hostname',
  'name',
  'max-commits',
  'notify-url',
  'token-file',
  'bind',
  'base',
  'head',
  'lcov',
  'title',
  'number',
  'url',
]);

function parseFlags(args) {
  const positionals = [];
  const flags = new Map();
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token === '--') {
      positionals.push(...args.slice(i + 1));
      break;
    }
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq > 2) {
        const key = token.slice(2, eq);
        const val = token.slice(eq + 1);
        if (BOOLEAN_FLAGS.has(key)) {
          const norm = val.trim().toLowerCase();
          if (norm === 'true' || norm === '1') flags.set(key, true);
          else if (norm === 'false' || norm === '0') flags.set(key, false);
          else throw new Error(`Invalid boolean value for --${key}: "${val}" (expected true or false).`);
        } else if (VALUE_FLAGS.has(key)) {
          if (!val.trim()) throw new Error(`Flag --${key} requires a non-empty value.`);
          flags.set(key, val);
        } else {
          throw new Error(`Unknown CLI flag: --${key}`);
        }
      } else {
        const key = token.slice(2);
        if (BOOLEAN_FLAGS.has(key)) {
          flags.set(key, true);
        } else if (VALUE_FLAGS.has(key)) {
          const next = args[i + 1];
          if (next === undefined || next.startsWith('--')) {
            throw new Error(`Flag --${key} requires a value.`);
          }
          flags.set(key, next);
          i += 1;
        } else {
          throw new Error(`Unknown CLI flag: --${key}`);
        }
      }
    } else if (token === '-h') {
      flags.set('help', true);
    } else if (token === '-v') {
      flags.set('version', true);
    } else if (token.startsWith('-') && token.length > 1) {
      throw new Error(`Unknown CLI flag: ${token}`);
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function parseStrictPort(rawValue, label = '--port') {
  const s = String(rawValue ?? '').trim();
  if (!/^\d+$/u.test(s)) {
    throw new Error(`Invalid ${label} value: "${s}" (expected integer 0..65535).`);
  }
  const port = Number.parseInt(s, 10);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid ${label} value: ${port} (expected 0..65535).`);
  }
  return port;
}

function parsePositiveInt(rawValue, label) {
  const s = String(rawValue ?? '').trim();
  if (!/^[1-9]\d*$/u.test(s)) {
    throw new Error(`Invalid ${label} value: "${s}" (expected positive integer >= 1).`);
  }
  const n = Number.parseInt(s, 10);
  if (!Number.isSafeInteger(n) || n < 1) {
    throw new Error(`Invalid ${label} value: "${s}" (expected safe positive integer >= 1).`);
  }
  return n;
}

function parseOptionalMaxCommits(flags) {
  if (!flags.has('max-commits')) return null;
  const raw = flags.get('max-commits');
  if (typeof raw !== 'string' || !/^[1-9]\d*$/u.test(raw.trim())) {
    throw new Error(`Invalid --max-commits value "${String(raw)}": must be a positive integer (>= 1).`);
  }
  const n = Number.parseInt(raw.trim(), 10);
  if (!Number.isSafeInteger(n) || n < 1) {
    throw new Error(`Invalid --max-commits value "${String(raw)}": must be a safe positive integer.`);
  }
  return n;
}

function resolveOrreryHomeDir(flags) {
  const explicit = flags.get('home');
  if (typeof explicit === 'string' && explicit.trim()) {
    return resolve(explicit.trim());
  }
  return resolve(resolveDefaultOrreryHome(process.env, homedir()));
}

function readTargetRepoAtInstanceDir(candidateDir) {
  const manifestPath = resolve(candidateDir, 'orrery.instance.json');
  if (!existsSync(manifestPath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, 'utf8'));
    return typeof parsed?.targetRepoPath === 'string' ? parsed.targetRepoPath : '';
  } catch {
    return '';
  }
}

/**
 * Accepts either an existing `<instanceDir>` (strictly outside any Git worktree — SEC-4!)
 * OR a target git `<repoPath>` whose managed instance lives under `orreryHome`.
 * Never trusts an `orrery.instance.json` planted inside ANY Git worktree (even unborn-HEAD; `agy E-5`, `Codex E3`)!
 */
function resolveInstanceDirFromArg(rawArg, flags) {
  const absArg = resolve(rawArg);
  const wt = inspectGitWorkTree(absArg);
  if (wt.insideWorkTree && wt.realToplevel) {
    // Target is inside a Git worktree (even unborn-HEAD!): ALWAYS resolve to a managed instance strictly outside any Git repo (SEC-4).
    const orreryHome = resolveOrreryHomeDir(flags);
    const loc = resolveManagedInstanceLocation({
      orreryHome,
      realToplevel: wt.realToplevel,
      ...(typeof flags.get('slug') === 'string' ? { explicitSlug: flags.get('slug') } : {}),
      readTargetRepoPathAt: readTargetRepoAtInstanceDir,
    });
    if (loc.alreadyInitialized && existsSync(resolve(loc.instanceDir, 'orrery.instance.json'))) {
      assertOutsideGitWorkTree(loc.instanceDir, wt.realToplevel, 'orrery', { forbidAnyGitWorkTree: true });
      return loc.instanceDir;
    }
    throw new Error(
      `No managed Orrery instance found for Git repository ${wt.realToplevel} (checked ${loc.instanceDir}). Run \`orrery init ${rawArg}\` or \`orrery ${rawArg}\` first (manifests inside target repositories are refused under SEC-4).`,
    );
  }
  const manifestPath = resolve(absArg, 'orrery.instance.json');
  if (existsSync(manifestPath)) {
    let targetRepoPath = null;
    try {
      const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
      if (typeof m?.targetRepoPath === 'string' && m.targetRepoPath.trim()) {
        targetRepoPath = m.targetRepoPath;
      }
    } catch {
      // let caller handle invalid manifest JSON
    }
    assertOutsideGitWorkTree(absArg, targetRepoPath, 'orrery', { forbidAnyGitWorkTree: true });
    return absArg;
  }
  return absArg;
}

function runNodeScriptJson(scriptPath, args) {
  const out = execFileSync(process.execPath, [scriptPath, ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(out.trim());
}

export async function runInit(args) {
  const { positionals, flags } = parseFlags(args);
  const rawRepoPath = positionals[0];
  const rawOutDir = flags.get('out');
  if (!rawRepoPath) {
    throw new Error(
      'Usage: orrery init <repoPath> [--out <instanceDir>] [--home <dir>] [--slug <slug>] [--port <port>] [--classifier <path>] [--hostname <host>] [--max-commits <N>] [--no-timelapse] [--force]',
    );
  }

  // Validate --max-commits and --port BEFORE creating directories or writing files (CC-SEC-4 / BF-7).
  const maxCommits = parseOptionalMaxCommits(flags);
  const port = flags.has('port') ? parseStrictPort(flags.get('port')) : 4173;

  const repoCheck = verifyGitRepoHead(rawRepoPath);
  if (!repoCheck.ok) {
    throw new Error(`orrery init failed closed (SEC-3/REQ-016): ${repoCheck.error}`);
  }
  const { realRepo, realToplevel, headFull } = repoCheck;
  const explicitSlug = typeof flags.get('slug') === 'string' ? flags.get('slug') : undefined;

  let derived;
  let instanceDir;
  let collisionDisambiguated = false;
  if (typeof rawOutDir === 'string' && rawOutDir.trim()) {
    derived = deriveInstanceSlug(explicitSlug || realToplevel);
    instanceDir = resolve(rawOutDir);
  } else {
    const orreryHome = resolveOrreryHomeDir(flags);
    const loc = resolveManagedInstanceLocation({
      orreryHome,
      realToplevel,
      ...(explicitSlug ? { explicitSlug } : {}),
      readTargetRepoPathAt: readTargetRepoAtInstanceDir,
    });
    derived = { projectSlug: loc.projectSlug, instanceName: loc.instanceName };
    instanceDir = resolve(loc.instanceDir);
    collisionDisambiguated = loc.collisionDisambiguated;
  }

  // SEC-4 fail-closed containment check against BOTH target repo AND any Git worktree (symmetric with status/refresh; `agy E-5`, `Codex E3`)!
  assertOutsideGitWorkTree(instanceDir, realToplevel, 'orrery init', { forbidAnyGitWorkTree: true });
  assertOutsideGitWorkTree(instanceDir, realRepo, 'orrery init');

  const force = flags.get('force') === true;
  const classifierOutPath = resolve(instanceDir, 'classifier.json');
  if (existsSync(classifierOutPath) && !force) {
    throw new Error(
      `orrery init refused (CC-SEC-4): ${classifierOutPath} already exists. Pass --force to overwrite an existing classifier file.`,
    );
  }

  // Validate supplied --classifier BEFORE creating instanceDir or writing any files (BF-7: zero partial writes + SEC-5 check)!
  const suppliedClassifierPath = typeof flags.get('classifier') === 'string' ? resolve(flags.get('classifier')) : null;
  let validatedSuppliedClassifier = null;
  let validatedSuppliedWarnings = [];
  if (suppliedClassifierPath) {
    if (!existsSync(suppliedClassifierPath)) {
      throw new Error(`Supplied --classifier file does not exist: ${suppliedClassifierPath}`);
    }
    let rawSupplied;
    try {
      rawSupplied = JSON.parse(readFileSync(suppliedClassifierPath, 'utf8'));
    } catch {
      throw new Error(`Supplied --classifier file is not valid JSON: ${suppliedClassifierPath}`);
    }
    const checked = validateDomainClassifierSpec(rawSupplied);
    if (!checked.ok) {
      throw new Error(`Supplied --classifier failed RFC9-55/SEC-5 validation: ${checked.error}`);
    }
    validatedSuppliedClassifier = checked.spec;
    validatedSuppliedWarnings = [...checked.warnings];
  }

  const hostname =
    (typeof flags.get('hostname') === 'string' && flags.get('hostname').trim()) ||
    `${derived.instanceName}.tailnet.internal`;
  const projectName =
    (typeof flags.get('name') === 'string' && flags.get('name').trim()) ||
    derived.projectSlug
      .split('-')
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join(' ');

  const mcpOutPath = resolve(instanceDir, '.mcp.json');
  const k3sOutPath = resolve(instanceDir, 'k3s-envoy-authentik.yaml');
  const manifestOutPath = resolve(instanceDir, 'orrery.instance.json');
  const refinementOutPath = resolve(instanceDir, 'classifier-refinement-prompt.md');
  const stateDirPath = resolve(instanceDir, '.orrery-state');

  const lockHandle = acquireInstanceLock(instanceDir);
  let stage = null;
  let committedGen = false;
  try {
    // Re-check no-overwrite & target-repo identity UNDER the exclusive lock so concurrent `init` calls
    // cannot slip past the pre-lock check without `--force` (`Codex R2-1 M7`)!
    if (!force && (existsSync(classifierOutPath) || existsSync(manifestOutPath))) {
      throw new Error(
        `orrery init refused (CC-SEC-4): existing instance artifact already present at ${instanceDir}. Pass --force to overwrite.`,
      );
    }
    let prevGenId = null;
    if (existsSync(manifestOutPath)) {
      let prevM;
      try {
        prevM = JSON.parse(readFileSync(manifestOutPath, 'utf8'));
      } catch {
        throw new Error(
          `orrery init refused: existing manifest at ${manifestOutPath} is unreadable or corrupt JSON. Inspect or remove it before re-initializing.`,
        );
      }
      if (!prevM || typeof prevM !== 'object' || typeof prevM.targetRepoPath !== 'string' || !prevM.targetRepoPath.trim()) {
        throw new Error(
          `orrery init refused: existing manifest at ${manifestOutPath} is missing targetRepoPath; cannot verify repository identity.`,
        );
      }
      prevGenId = extractGenIdFromRelPath(prevM.snapshotPath);
      // Refuse retargeting an existing instance directory to a DIFFERENT repository even with `--force`
      // so live daemon `initialTargetRepo` identity can never silently diverge from disk geography (`Codex M5`).
      let prevReal = resolve(prevM.targetRepoPath.trim());
      try { prevReal = realpathSync(prevReal); } catch { /* keep resolved path */ }
      if (prevReal !== realToplevel) {
        throw new Error(
          `orrery init refused: existing instance at ${instanceDir} tracks a different repository (${safeBoundaryEcho(prevM.targetRepoPath)}). Use a distinct --out directory instead of overwriting across repositories.`,
        );
      }
    }

    // Check whether a verified live daemon is already serving this instance (e.g. `orrery open --force`; `Codex M4`)
    // so we preserve its active listener URL in `.mcp.json` and notify it after publishing the new generation!
    let verifiedLiveOrigin = null;
    let verifiedLiveHint = null;
    const liveHint = readListeningHint(instanceDir);
    if (liveHint && liveHint.pid !== process.pid) {
      const candidateOrigin = `http://${formatUrlHost(liveHint.host)}:${liveHint.port}`;
      const liveCheck = await verifyLiveInstanceListener(candidateOrigin, liveHint.daemonNonce);
      if (liveCheck.ok) {
        verifiedLiveOrigin = candidateOrigin;
        verifiedLiveHint = liveHint;
      }
    }

    stage = createGenerationStage(instanceDir);
    // 1. Read-only snapshot + full-resolution (or explicitly declared bounded) timelapse observation pinned to headFull (SEC-3).
    const snapMeta = runNodeScriptJson(OBSERVE_SCRIPT, [
      realToplevel,
      stage.snapAbs,
      derived.projectSlug,
      projectName,
      '--rev',
      headFull,
      '--write-history-cache',
      stage.snapCacheAbs,
    ]);

    const skipTimelapse = flags.get('no-timelapse') === true;
    let timelapseMeta = null;
    if (!skipTimelapse) {
      const tlArgs = [
        realToplevel,
        stage.tlAbs,
        derived.projectSlug,
        projectName,
        '--rev',
        headFull,
        '--write-history-cache',
        stage.tlCacheAbs,
      ];
      if (maxCommits !== null) {
        tlArgs.push('--max-commits', String(maxCommits));
      }
      timelapseMeta = runNodeScriptJson(OBSERVE_TIMELAPSE_SCRIPT, tlArgs);
    }

    // 2. Load staged snapshot and apply pre-validated --classifier or auto-bootstrap deterministic classifier scaffold BEFORE publishing!
    const rawSnapshot = JSON.parse(readFileSync(stage.snapAbs, 'utf8'));

    let classifierSpec;
    let coverage;
    let adoptionStatus = 'unadopted-scaffold';
    let refinementPrompt = null;
    let warnings = [];

    if (validatedSuppliedClassifier) {
      classifierSpec = validatedSuppliedClassifier;
      const applied = applyDeterministicClassifier(rawSnapshot, classifierSpec, {
        minBar: DEFAULT_MIN_CLASSIFICATION_BAR,
        enforceBar: false,
      });
      coverage = applied.coverage;
      warnings = [...validatedSuppliedWarnings, ...applied.warnings];
      adoptionStatus = classifierSpec.adoptionRef ? 'adopted' : 'unadopted-scaffold';
      if (!coverage.meetsBar) {
        refinementPrompt = buildClassifierRefinementPrompt(derived.projectSlug, coverage, 'classifier.json');
      }
    } else {
      const boot = bootstrapDeterministicClassifier(rawSnapshot, {
        projectSlug: derived.projectSlug,
        minBar: DEFAULT_MIN_CLASSIFICATION_BAR,
        classifierPath: 'classifier.json',
      });
      classifierSpec = boot.classifierSpec;
      coverage = boot.coverage;
      refinementPrompt = boot.refinementPrompt;
      warnings = [...boot.warnings];
      adoptionStatus = 'unadopted-scaffold';
      // Persist bootstrapped unadopted capabilities in staged snapshot before atomic generation commit.
      if (boot.capabilities.length > rawSnapshot.capabilities.length) {
        writeFileAtomic(
          stage.snapAbs,
          JSON.stringify({ ...rawSnapshot, capabilities: boot.capabilities }, null, 2),
        );
      }
    }

    // Stage committed classifier inside `.orrery-state/generations/<genId>/classifier.json` and defer ALL
    // shared top-level config writes (`classifier.json`, `.mcp.json`, `k3s-envoy-authentik.yaml`, refinement prompt)
    // until AFTER atomic manifest publication so an interrupted `init --force` leaves the previous generation 100% untouched (`Codex R2-1 M5`, `Claude R2-1`)!
    writeFileAtomic(stage.clsAbs, `${JSON.stringify(classifierSpec, null, 2)}\n`);

    // 3. Prepare credential-free .mcp.json bound to this instance (preserving verified live daemon URL if running; `Codex M4`).
    const displayPort = port === 0 ? (verifiedLiveHint?.port ?? 4173) : port;
    const baseUrl = verifiedLiveOrigin ?? `http://127.0.0.1:${displayPort}`;
    const mcpConfig = buildInstanceMcpConfig({
      instanceName: derived.instanceName,
      baseUrl,
      mcpServerEntrypoint: MCP_SERVER_SCRIPT,
      credentialPathHint: resolve(stateDirPath, CREDENTIAL_FILE_NAME),
    });

    // 4. Prepare declarative non-deployed k3s Envoy + Authentik template (D19 / VIS-4 Owner-Class 4).
    const k3sYaml = buildK3sEnvoyAuthentikManifest({
      instanceName: derived.instanceName,
      projectSlug: derived.projectSlug,
      hostname,
      port: displayPort,
    });

    const postCommitWrites = [
      { dstRel: '.mcp.json', content: `${JSON.stringify(mcpConfig, null, 2)}\n` },
      { dstRel: 'k3s-envoy-authentik.yaml', content: k3sYaml },
      ...(refinementPrompt ? [{ dstRel: 'classifier-refinement-prompt.md', content: refinementPrompt }] : []),
    ];
    const postCommitRemoves = refinementPrompt ? [] : ['classifier-refinement-prompt.md'];

    // 5. Commit generation atomically via shared publisher (`Codex S5`, `Codex M4`, `Codex R2-1 M5`) and notify live daemon if running!
    const declaredCommitRange = timelapseMeta?.declaredCommitRange ?? null;
    const classifierDigest = computeClassifierDigest(classifierSpec);
    const manifest = {
      schema: INSTANCE_MANIFEST_SCHEMA,
      slug: derived.projectSlug,
      instanceName: derived.instanceName,
      projectName,
      targetRepoPath: realToplevel,
      port,
      hostname,
      generationId: stage.genId,
      observationPolicyVersion: OBSERVATION_POLICY_VERSION,
      lastObservedCommit: headFull,
      observedAt: new Date().toISOString(),
      freshness: 'fresh',
      freshnessReason: null,
      ...(typeof snapMeta?.shallowDigest === 'string' ? { shallowDigest: snapMeta.shallowDigest } : {}),
      ...(typeof snapMeta?.totalCommits === 'number' ? { observedTotalCommits: snapMeta.totalCommits } : {}),
      ...(maxCommits !== null ? { requestedMaxCommits: maxCommits } : {}),
      ...(declaredCommitRange ? { declaredCommitRange } : {}),
      classifierAdoptionStatus: adoptionStatus,
      classifierPath: 'classifier.json',
      committedClassifierPath: stage.clsRel,
      classifierDigest,
      snapshotPath: stage.snapRel,
      timelapsePath: skipTimelapse ? '' : stage.tlRel,
      mcpConfigPath: '.mcp.json',
      k3sManifestPath: 'k3s-envoy-authentik.yaml',
      refinementPromptPath: refinementPrompt ? 'classifier-refinement-prompt.md' : null,
    };
    const tokenFile = resolve(stateDirPath, CREDENTIAL_FILE_NAME);
    const notifyRes = await publishCommittedGeneration({
      instanceDir,
      manifestPath: manifestOutPath,
      manifestPayload: manifest,
      stage,
      wantTimelapse: !skipTimelapse,
      prevGenId,
      syncClassifierToPath: classifierOutPath,
      postCommitWrites,
      postCommitRemoves,
      notifyUrl: verifiedLiveOrigin ? `${verifiedLiveOrigin}/api/instances/refresh-notify` : null,
      tokenFile,
      notifyPayload: {
        instanceName: manifest.instanceName,
        instanceSlug: manifest.slug,
        generationId: stage.genId,
        headCommit: headFull,
      },
      notifyOpts: {
        explicitTokenFile: false,
        verifyLiveness: true,
        expectedDaemonNonce: verifiedLiveHint?.daemonNonce ?? null,
      },
      onManifestCommitted: () => {
        committedGen = true;
      },
    });

    return {
      ok: true,
      command: 'init',
      instanceDir,
      instanceName: manifest.instanceName,
      slug: manifest.slug,
      targetRepoPath: realToplevel,
      headCommit: headFull,
      collisionDisambiguated,
      classifierAdoptionStatus: adoptionStatus,
      coverage: formatCoverageSummary(coverage, true),
      timelapseFrames: timelapseMeta?.frames ?? 0,
      declaredCommitRange,
      refinementPromptPath: refinementPrompt ? refinementOutPath : null,
      mcpConfigPath: mcpOutPath,
      k3sManifestPath: k3sOutPath,
      manifestPath: manifestOutPath,
      notifyStatus: notifyRes.notifyStatus,
      notifyHttpStatus: notifyRes.notifyHttpStatus,
      warnings,
    };
  } finally {
    if (stage && !committedGen) {
      try { rmSync(stage.absDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
    releaseInstanceLock(lockHandle);
  }
}

function readListeningHint(instanceDir) {
  const jsonFile = resolve(instanceDir, '.orrery-state', 'listening.json');
  if (!existsSync(jsonFile)) return null;
  try {
    const parsed = JSON.parse(readFileSync(jsonFile, 'utf8'));
    const port = Number(parsed?.port);
    const pid = Number(parsed?.pid);
    // Require explicit daemonNonce for automatic listener discovery (`Codex M4`) so incomplete/legacy hints never bypass nonce verification!
    const daemonNonce = typeof parsed?.daemonNonce === 'string' && parsed.daemonNonce.trim() ? parsed.daemonNonce.trim() : null;
    if (daemonNonce && Number.isInteger(port) && port >= 1 && port <= 65535 && Number.isInteger(pid) && isPidAlive(pid)) {
      const host = typeof parsed.host === 'string' && parsed.host.trim() ? parsed.host.trim() : '127.0.0.1';
      return {
        port,
        pid,
        host,
        daemonNonce,
        instanceName: typeof parsed.instanceName === 'string' ? parsed.instanceName : null,
        slug: typeof parsed.slug === 'string' ? parsed.slug : null,
        ...(typeof parsed.devNoAuth === 'boolean' ? { devNoAuth: parsed.devNoAuth } : {}),
      };
    }
  } catch {
    // ignore corrupt hint
  }
  return null;
}

async function verifyLiveInstanceListener(baseOrigin, expectedNonce) {
  try {
    const liveRes = await fetch(`${baseOrigin}/api/liveness`, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(3000),
    });
    if (!liveRes.ok) return { ok: false, reason: 'server-offline' };
    const liveJson = await liveRes.json().catch(() => null);
    if (liveJson?.service !== 'syzygy-map-surface') return { ok: false, reason: 'not-orrery-service' };
    if (expectedNonce) {
      const gotNonce = (liveRes.headers.get('x-orrery-daemon-nonce') || '').trim();
      if (!gotNonce || gotNonce !== expectedNonce) {
        return { ok: false, reason: 'instance-nonce-mismatch' };
      }
    }
    return { ok: true, reason: 'verified' };
  } catch {
    return { ok: false, reason: 'server-offline' };
  }
}

async function postAuthenticatedJson(url, tokenFile, payload, contextLabel = 'orrery refresh', options = {}) {
  const urlCheck = validateLoopbackOrTailnetUrl(url, {
    label: '--notify-url',
    allowTailnetCgnatHttp: true,
    forbidQueryAndHash: true,
  });
  if (!urlCheck.ok) {
    throw new Error(`${contextLabel} refused (SEC-1): ${urlCheck.reason}`);
  }
  let token = '';
  if (options.explicitTokenFile) {
    if (!existsSync(tokenFile)) {
      throw new Error(`${contextLabel} refused: explicit --token-file does not exist (${safeBoundaryEcho(tokenFile)}).`);
    }
    token = readFileSync(tokenFile, 'utf8').trim();
  } else {
    const envTok = (process.env.ORRERY_AUTH_TOKEN || '').trim();
    token =
      (envTok && !/^\$\{[^}]+\}$/u.test(envTok) ? envTok : '') ||
      (existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : '');
  }
  try {
    // Verify target is the EXACT Orrery listener (service + per-process daemonNonce) BEFORE sending Bearer token on auto-discovered ports (`Codex M5`)!
    if (options.verifyLiveness) {
      const baseOrigin = new URL(urlCheck.url).origin;
      const check = await verifyLiveInstanceListener(baseOrigin, options.expectedDaemonNonce ?? null);
      if (!check.ok) {
        return { ok: false, notifyStatus: check.reason, notifyHttpStatus: null };
      }
    }
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(urlCheck.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
    const responseBody = res.ok ? await res.json().catch(() => null) : null;
    return {
      ok: res.ok,
      notifyStatus: res.ok ? 'notified' : res.status === 401 || res.status === 403 ? 'auth-refused' : res.status === 409 ? 'instance-mismatch' : 'notify-error',
      notifyHttpStatus: res.status,
      responseBody,
    };
  } catch {
    return { ok: false, notifyStatus: 'server-offline', notifyHttpStatus: null };
  }
}

/**
 * Single strict reload acknowledgment validator shared by `notifyRunningInstance` and
 * `runServe` startup reconciliation (`Codex M3 + Simpl #2`):
 * refuses `null`/`{}`/missing `ok: true`, missing/mismatched `generationId`, and missing/mismatched revision!
 */
function validateReloadAcknowledgment(res, expectedGenId, expectedHeadCommit) {
  if (!res.ok) {
    return { ok: false, notifyStatus: res.notifyStatus, notifyHttpStatus: res.notifyHttpStatus };
  }
  const body = res.responseBody;
  if (!body || typeof body !== 'object' || body.ok !== true) {
    return { ok: false, notifyStatus: 'invalid-ack', notifyHttpStatus: res.notifyHttpStatus };
  }
  const wantGen = typeof expectedGenId === 'string' ? expectedGenId.trim() : '';
  const ackGen = typeof body.generationId === 'string' ? body.generationId.trim() : '';
  if (wantGen) {
    if (!ackGen) return { ok: false, notifyStatus: 'invalid-ack', notifyHttpStatus: res.notifyHttpStatus };
    if (ackGen !== wantGen) return { ok: false, notifyStatus: 'generation-mismatch', notifyHttpStatus: res.notifyHttpStatus };
  }
  const wantRev = typeof expectedHeadCommit === 'string' ? expectedHeadCommit.trim() : '';
  const ackRev =
    typeof body.loadedSnapshotFullSha === 'string' && body.loadedSnapshotFullSha.trim()
      ? body.loadedSnapshotFullSha.trim()
      : typeof body.loadedSnapshotRevision === 'string' && body.loadedSnapshotRevision.trim()
        ? body.loadedSnapshotRevision.trim()
        : typeof body.snapshotRevision === 'string'
          ? body.snapshotRevision.trim()
          : '';
  if (wantRev) {
    if (!ackRev) return { ok: false, notifyStatus: 'invalid-ack', notifyHttpStatus: res.notifyHttpStatus };
    // Require exact full-SHA equality whenever `wantRev` is a full commit SHA (never accept a 7/12-char prefix; `Codex M3 + Simpl #5`)!
    if (!revisionsEqualExact(wantRev, ackRev)) {
      return { ok: false, notifyStatus: 'revision-mismatch', notifyHttpStatus: res.notifyHttpStatus };
    }
  }
  return { ok: true, notifyStatus: 'notified', notifyHttpStatus: res.notifyHttpStatus };
}

async function notifyRunningInstance(notifyUrl, tokenFile, payload, options = {}) {
  if (!notifyUrl) {
    return { notifyStatus: 'server-offline', notifyHttpStatus: null };
  }
  const res = await postAuthenticatedJson(notifyUrl, tokenFile, payload, 'orrery refresh', options);
  const validated = validateReloadAcknowledgment(res, payload?.generationId, payload?.headCommit);
  return { notifyStatus: validated.notifyStatus, notifyHttpStatus: validated.notifyHttpStatus };
}

export async function runRefresh(args, internalOverrides = {}) {
  const { positionals, flags } = parseFlags(args);
  const rawArg = positionals[0];
  if (!rawArg) {
    throw new Error('Usage: orrery refresh <instanceDir|repoPath> [--home <dir>] [--notify-url <url>] [--token-file <path>] [--max-commits <N>] [--no-timelapse] [--force]');
  }
  const maxCommitsOverride = parseOptionalMaxCommits(flags);
  const forceReobserve = flags.get('force') === true;

  const instanceDir = resolveInstanceDirFromArg(rawArg, flags);
  const manifestPath = resolve(instanceDir, 'orrery.instance.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`No orrery.instance.json found at ${manifestPath}`);
  }

  // Validate --notify-url BEFORE acquiring lock or observing (`agy M-3`, `Codex M2`).
  const explicitNotifyUrlRaw = typeof flags.get('notify-url') === 'string' && flags.get('notify-url').trim() ? flags.get('notify-url').trim() : null;
  const explicitNotifyUrl = explicitNotifyUrlRaw
    ? normalizeNotifyUrl(explicitNotifyUrlRaw, '/api/instances/refresh-notify', 'orrery refresh')
    : null;
  const explicitTokenFile = typeof flags.get('token-file') === 'string';
  const tokenFile = explicitTokenFile
    ? resolve(flags.get('token-file'))
    : resolve(instanceDir, '.orrery-state', CREDENTIAL_FILE_NAME);
  // Fail fast BEFORE staging or publishing if caller explicitly named a missing `--token-file` (`Codex R5 E1`, `Claude R5 B1`)!
  if (explicitTokenFile && !existsSync(tokenFile)) {
    throw new Error(`orrery refresh refused: explicit --token-file does not exist (${safeBoundaryEcho(tokenFile)}).`);
  }

  // Acquire exclusive token-owned lock BEFORE reading manifest/classifier so concurrent refresh/init cannot race (`Codex E11`)!
  const lockHandle = acquireInstanceLock(instanceDir);
  let stage = null;
  let committedGen = false;
  try {
    const manifest = recoverPendingPublication(
      instanceDir,
      manifestPath,
      JSON.parse(readFileSync(manifestPath, 'utf8')),
    );
    assertOutsideGitWorkTree(instanceDir, manifest.targetRepoPath, 'orrery refresh', { forbidAnyGitWorkTree: true });
    const prevSnapPath = assertConfinedInsideInstanceDir(instanceDir, manifest.snapshotPath || 'snapshot.json', 'snapshotPath');
    const wantTimelapse =
      flags.get('no-timelapse') !== true &&
      (Boolean(manifest.timelapsePath) || maxCommitsOverride !== null || internalOverrides.enableTimelapse === true);
    const prevTlPath = manifest.timelapsePath
      ? assertConfinedInsideInstanceDir(instanceDir, manifest.timelapsePath, 'timelapsePath')
      : null;
    const timelapseNewlyEnabled = wantTimelapse && (!prevTlPath || !existsSync(prevTlPath));
    const timelapseDisabledNow = !wantTimelapse && Boolean(manifest.timelapsePath);
    const hasDeclaredClassifier = typeof manifest.classifierPath === 'string' && manifest.classifierPath.trim() !== '';
    const classifierOutPath = hasDeclaredClassifier
      ? assertConfinedInsideInstanceDir(instanceDir, manifest.classifierPath, 'classifierPath')
      : null;

    // Auto-discovery ONLY notifies a verified live listener from listening.json (NEVER falls back to stale manifest.port; `Codex M5`).
    const liveHint = explicitNotifyUrl ? null : readListeningHint(instanceDir);
    const notifyUrl =
      explicitNotifyUrl ||
      (liveHint ? `http://${formatUrlHost(liveHint.host)}:${liveHint.port}/api/instances/refresh-notify` : null);
    const notifyOpts = {
      explicitTokenFile,
      verifyLiveness: !explicitNotifyUrl,
      expectedDaemonNonce: liveHint?.daemonNonce ?? null,
    };

    const prevGenId = manifest.generationId || extractGenIdFromRelPath(manifest.snapshotPath);
    const prevSnapCachePath = prevGenId
      ? resolve(dirname(prevSnapPath), 'snap-cache.json')
      : null;
    const prevTlCachePath = prevTlPath
      ? resolve(dirname(prevTlPath), 'tl-cache.json')
      : null;
    const policyVersionChanged = manifest.observationPolicyVersion !== OBSERVATION_POLICY_VERSION;
    const effectiveForceReobserve = forceReobserve || policyVersionChanged;
    let markedBroken = false;

    const markBrokenPreservingLastGood = async (reason) => {
      markedBroken = true;
      const brokenManifest = {
        ...manifest,
        freshness: 'broken',
        freshnessReason: reason,
        observedAt: new Date().toISOString(),
      };
      writeFileAtomic(manifestPath, `${JSON.stringify(brokenManifest, null, 2)}\n`);
      const notifyOutcome = await notifyRunningInstance(notifyUrl, tokenFile, {
        instanceName: manifest.instanceName,
        instanceSlug: manifest.slug,
        generationId: prevGenId,
        ...(typeof manifest.lastObservedCommit === 'string' && manifest.lastObservedCommit.trim()
          ? { headCommit: manifest.lastObservedCommit.trim() }
          : {}),
        freshness: 'broken',
        freshnessReason: reason,
      }, notifyOpts);
      return { brokenManifest, notifyOutcome };
    };

    const validateClassifierAgainstSnapshot = (snapPathToCheck) => {
      if (!hasDeclaredClassifier || !classifierOutPath) {
        return { ok: true, coverageSummary: null, validatedSpec: null };
      }
      if (!existsSync(classifierOutPath)) {
        // Missing required classifier referenced by manifest MUST fail closed (`Codex R2-1 M6`)!
        return {
          ok: false,
          error: `required classifier file "${manifest.classifierPath}" is missing on disk`,
        };
      }
      let clsSpec;
      try {
        clsSpec = JSON.parse(readFileSync(classifierOutPath, 'utf8'));
      } catch (err) {
        return {
          ok: false,
          error: `classifier.json is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
      const checkedCls = validateDomainClassifierSpec(clsSpec);
      if (!checkedCls.ok) {
        return {
          ok: false,
          error: `classifier.json failed RFC9-55/SEC-5 validation: ${checkedCls.error}`,
        };
      }
      const snapNow = JSON.parse(readFileSync(snapPathToCheck, 'utf8'));
      const applied = applyDeterministicClassifier(snapNow, checkedCls.spec, {
        minBar: DEFAULT_MIN_CLASSIFICATION_BAR,
        enforceBar: false,
      });
      return { ok: true, coverageSummary: formatCoverageSummary(applied.coverage), validatedSpec: checkedCls.spec };
    };

    const observeSnapshotIntoStage = (stageTarget, realTop, revFull) => {
      const obsArgs = [
        realTop,
        stageTarget.snapAbs,
        manifest.slug,
        manifest.projectName,
        '--rev',
        revFull,
        '--write-history-cache',
        stageTarget.snapCacheAbs,
      ];
      if (!effectiveForceReobserve && prevSnapCachePath && existsSync(prevSnapCachePath)) {
        obsArgs.push('--history-cache', prevSnapCachePath);
      }
      const snapMeta = runNodeScriptJson(OBSERVE_SCRIPT, obsArgs);
      const freshRawSnap = JSON.parse(readFileSync(stageTarget.snapAbs, 'utf8'));
      if (manifest.classifierAdoptionStatus === 'unadopted-scaffold' && existsSync(prevSnapPath)) {
        try {
          const prevSnap = JSON.parse(readFileSync(prevSnapPath, 'utf8'));
          const existingCapIds = new Set(freshRawSnap.capabilities.map((c) => c.id));
          const carried = (prevSnap.capabilities || []).filter(
            (c) => c.adoptionState === 'unadopted-draft' && !existingCapIds.has(c.id),
          );
          if (carried.length > 0) {
            writeFileSync(
              stageTarget.snapAbs,
              JSON.stringify({ ...freshRawSnap, capabilities: [...freshRawSnap.capabilities, ...carried] }, null, 2),
              'utf8',
            );
          }
        } catch {
          // Fall back to freshly observed snapshot cleanly.
        }
      }
      return snapMeta;
    };

    // Unified validated publication helper delegating to shared `publishCommittedGeneration` (`Codex S5`, `Codex E2..E4`, `Codex R2-1 M5/M6/M8`).
    const commitValidatedGeneration = async (stageTarget, headFullVal, tlRes, snapMeta, effMaxCommits) => {
      const clsCheck = validateClassifierAgainstSnapshot(stageTarget.snapAbs);
      if (!clsCheck.ok) {
        const reason = `orrery refresh aborted (last-good preserved): ${clsCheck.error}`;
        await markBrokenPreservingLastGood(reason);
        throw new Error(reason);
      }
      if (clsCheck.validatedSpec) {
        writeFileAtomic(stageTarget.clsAbs, `${JSON.stringify(clsCheck.validatedSpec, null, 2)}\n`);
      }
      const declaredCommitRange =
        tlRes !== null
          ? (tlRes.declaredCommitRange ?? null)
          : (wantTimelapse ? (manifest.declaredCommitRange ?? null) : null);
      const { declaredCommitRange: _staleRange, requestedMaxCommits: _staleReqMax, ...manifestBase } = manifest;
      const shallowDigestVal =
        typeof snapMeta?.shallowDigest === 'string'
          ? snapMeta.shallowDigest
          : typeof tlRes?.shallowDigest === 'string'
            ? tlRes.shallowDigest
            : manifest.shallowDigest;
      const totalCommitsVal =
        typeof snapMeta?.totalCommits === 'number'
          ? snapMeta.totalCommits
          : typeof tlRes?.totalCommits === 'number'
            ? tlRes.totalCommits
            : manifest.observedTotalCommits;
      const updatedManifest = {
        ...manifestBase,
        generationId: stageTarget.genId,
        observationPolicyVersion: OBSERVATION_POLICY_VERSION,
        snapshotPath: stageTarget.snapRel,
        timelapsePath: wantTimelapse ? stageTarget.tlRel : '',
        ...(clsCheck.validatedSpec
          ? {
              committedClassifierPath: stageTarget.clsRel,
              classifierDigest: computeClassifierDigest(clsCheck.validatedSpec),
            }
          : {}),
        lastObservedCommit: headFullVal,
        observedAt: new Date().toISOString(),
        freshness: 'fresh',
        freshnessReason: null,
        ...(typeof shallowDigestVal === 'string' ? { shallowDigest: shallowDigestVal } : {}),
        ...(typeof totalCommitsVal === 'number' ? { observedTotalCommits: totalCommitsVal } : {}),
        ...(effMaxCommits !== null ? { requestedMaxCommits: effMaxCommits } : {}),
        ...(declaredCommitRange ? { declaredCommitRange } : {}),
      };
      const { notifyStatus, notifyHttpStatus } = await publishCommittedGeneration({
        instanceDir,
        manifestPath,
        manifestPayload: updatedManifest,
        stage: stageTarget,
        wantTimelapse,
        prevGenId,
        explicitNotifyUrl,
        notifyUrl,
        tokenFile,
        notifyPayload: {
          instanceName: manifest.instanceName,
          instanceSlug: manifest.slug,
          generationId: stageTarget.genId,
          headCommit: headFullVal,
        },
        notifyOpts,
        onManifestCommitted: () => {
          committedGen = true;
        },
      });
      return { coverageSummary: clsCheck.coverageSummary, declaredCommitRange, notifyStatus, notifyHttpStatus };
    };

    try {
      const repoCheck = verifyGitRepoHead(manifest.targetRepoPath);
      if (!repoCheck.ok) {
        const reason = `${repoCheck.error}. Recovery: restore read access to ${manifest.targetRepoPath} and re-run \`orrery refresh ${instanceDir}\`.`;
        const { notifyOutcome } = await markBrokenPreservingLastGood(reason);
        return {
          ok: false,
          command: 'refresh',
          freshness: 'broken',
          lastGoodPreserved: true,
          error: reason,
          manifestPath,
          ...notifyOutcome,
        };
      }

      const { realToplevel, headFull } = repoCheck;
      const prevEffectiveMax = manifest.requestedMaxCommits ?? manifest.declaredCommitRange?.maxCommits ?? null;
      const effectiveMaxCommits = maxCommitsOverride !== null ? maxCommitsOverride : prevEffectiveMax;
      const rangeChanged = maxCommitsOverride !== null && maxCommitsOverride !== prevEffectiveMax;

      // Detect shallow<->full OR shallow-deepening boundary change for snapshot-only instances too (`Codex E3/E4`).
      let snapshotFidelityChanged = false;
      if (!wantTimelapse && existsSync(prevSnapPath)) {
        try {
          const prevSnapMeta = JSON.parse(readFileSync(prevSnapPath, 'utf8'));
          const boundary = inspectShallowBoundary(realToplevel, sharedGitText);
          if (!boundary.ok) {
            // Fail closed when shallow-boundary probe cannot verify fidelity (`Codex E3`): force fresh observation.
            snapshotFidelityChanged = true;
          } else {
            const prevFidelity = prevSnapMeta?.evaluation?.gitHistoryFidelity;
            if (prevFidelity === 'unknown' || prevFidelity === undefined) {
              // Previously uncertain observation must re-observe once shallow-boundary probing succeeds (`Codex R5 F10`)!
              snapshotFidelityChanged = true;
            } else {
              const prevWasShallow = prevFidelity === 'shallow';
              const prevShallowDigest = typeof manifest.shallowDigest === 'string' ? manifest.shallowDigest : (prevWasShallow ? null : 'none');
              if (boundary.isShallow !== prevWasShallow || (prevShallowDigest !== null && boundary.shallowDigest !== prevShallowDigest)) {
                snapshotFidelityChanged = true;
              } else if (boundary.isShallow && prevShallowDigest === null) {
                // Legacy shallow snapshot-only manifest without recorded shallowDigest: re-observe once to bind exact boundary!
                snapshotFidelityChanged = true;
              }
            }
          }
        } catch {
          // Fail closed when shallow-boundary fidelity cannot be verified (`Codex E3/M5`): force fresh observation.
          snapshotFidelityChanged = true;
        }
      }

      // Detect editable classifier content edits on unchanged HEAD so `committedClassifierPath` and
      // `classifierDigest` never lag behind `classifier.json` (`Codex R2-2 M5`)!
      let classifierContentChanged = false;
      if (hasDeclaredClassifier && classifierOutPath && existsSync(classifierOutPath)) {
        try {
          const parsedCls = JSON.parse(readFileSync(classifierOutPath, 'utf8'));
          const checkedCls = validateDomainClassifierSpec(parsedCls);
          if (checkedCls.ok) {
            const curDigest = computeClassifierDigest(checkedCls.spec);
            if (manifest.classifierDigest !== curDigest) {
              classifierContentChanged = true;
            }
          }
        } catch {
          // Malformed classifier will be rejected fail-closed below
        }
      }

      // Fast steady-state path: when HEAD, policy version, mode, range, classifier content, and shallow fidelity are unchanged, verify timelapse reuse cleanly!
      if (
        !effectiveForceReobserve &&
        !rangeChanged &&
        !timelapseNewlyEnabled &&
        !timelapseDisabledNow &&
        !snapshotFidelityChanged &&
        !classifierContentChanged &&
        manifest.lastObservedCommit === headFull &&
        manifest.freshness === 'fresh' &&
        existsSync(prevSnapPath) &&
        (!wantTimelapse || (prevTlPath && existsSync(prevTlPath)))
      ) {
        let timelapseFrames = 0;
        let timelapseResult = null;
        let rebuiltHistory = false;
        let tagsOnlyUpdated = false;
        if (wantTimelapse && prevTlPath && existsSync(prevTlPath)) {
          stage = createGenerationStage(instanceDir);
          const tlArgs = [
            realToplevel,
            stage.tlAbs,
            manifest.slug,
            manifest.projectName,
            '--rev',
            headFull,
            '--existing',
            prevTlPath,
            '--skip-unchanged-write',
            '--write-history-cache',
            stage.tlCacheAbs,
          ];
          if (prevTlCachePath && existsSync(prevTlCachePath)) {
            tlArgs.push('--history-cache', prevTlCachePath);
          }
          if (effectiveMaxCommits !== null) tlArgs.push('--max-commits', String(effectiveMaxCommits));
          timelapseResult = runNodeScriptJson(OBSERVE_TIMELAPSE_SCRIPT, tlArgs);
          timelapseFrames = timelapseResult?.frames ?? 0;
          rebuiltHistory =
            timelapseResult?.treeParityStatus !== 'reused-unchanged-head' &&
            timelapseResult?.treeParityStatus !== 'reused-unchanged-head-verified' &&
            timelapseResult?.treeParityStatus !== 'reused-unchanged-head-tags-unavailable';
          tagsOnlyUpdated = !rebuiltHistory && timelapseResult?.tagsChanged === true;
        }

        if (rebuiltHistory || tagsOnlyUpdated) {
          let snapMeta = null;
          if (rebuiltHistory) {
            snapMeta = observeSnapshotIntoStage(stage, realToplevel, headFull);
          } else {
            copyFileSync(prevSnapPath, stage.snapAbs);
            if (prevSnapCachePath && existsSync(prevSnapCachePath)) {
              try { copyFileSync(prevSnapCachePath, stage.snapCacheAbs); } catch { /* ignore */ }
            }
          }
          const pub = await commitValidatedGeneration(stage, headFull, timelapseResult, snapMeta, effectiveMaxCommits);
          return {
            ok: true,
            command: 'refresh',
            instanceName: manifest.instanceName,
            previousCommit: manifest.lastObservedCommit,
            headCommit: headFull,
            incremental: true,
            unchangedFastPath: false,
            tagsChanged: tagsOnlyUpdated,
            newCommits: 0,
            divergenceRebuilt: timelapseResult?.divergenceRebuilt ?? false,
            shallowDeepenedRebuilt: timelapseResult?.shallowDeepenedRebuilt ?? false,
            rollingWindowReanchored: timelapseResult?.rollingWindowReanchored ?? false,
            timelapseFrames,
            declaredCommitRange: pub.declaredCommitRange,
            freshness: 'fresh',
            coverage: pub.coverageSummary,
            notifyStatus: pub.notifyStatus,
            notifyHttpStatus: pub.notifyHttpStatus,
          };
        }

        // True no-op steady-state fast path: validate classifier (marking freshness broken if corrupted/missing; `Codex W1 / R2-1 M6`) without rewriting generations!
        const clsCheck = validateClassifierAgainstSnapshot(prevSnapPath);
        if (!clsCheck.ok) {
          const reason = `orrery refresh aborted (last-good preserved): ${clsCheck.error}`;
          await markBrokenPreservingLastGood(reason);
          throw new Error(reason);
        }
        const { notifyStatus, notifyHttpStatus } = await notifyRunningInstance(notifyUrl, tokenFile, {
          instanceName: manifest.instanceName,
          instanceSlug: manifest.slug,
          generationId: prevGenId,
          headCommit: headFull,
        }, notifyOpts);
        return {
          ok: true,
          command: 'refresh',
          instanceName: manifest.instanceName,
          previousCommit: manifest.lastObservedCommit,
          headCommit: headFull,
          incremental: true,
          unchangedFastPath: timelapseResult?.tagsUnavailable !== true,
          tagsChanged: false,
          ...(timelapseResult?.tagsUnavailable === true ? { tagsUnavailable: true } : {}),
          newCommits: 0,
          divergenceRebuilt: false,
          shallowDeepenedRebuilt: false,
          rollingWindowReanchored: false,
          timelapseFrames,
          declaredCommitRange: timelapseResult?.declaredCommitRange ?? manifest.declaredCommitRange ?? null,
          freshness: 'fresh',
          coverage: clsCheck.coverageSummary,
          notifyStatus,
          notifyHttpStatus,
        };
      }

      // Stage complete new generation into immutable `.orrery-state/generations/<genId>/` BEFORE touching manifest or last-good artifacts!
      stage = createGenerationStage(instanceDir);
      const snapMeta = observeSnapshotIntoStage(stage, realToplevel, headFull);

      let timelapseResult = null;
      if (wantTimelapse) {
        const tlArgs = [
          realToplevel,
          stage.tlAbs,
          manifest.slug,
          manifest.projectName,
          '--rev',
          headFull,
          '--write-history-cache',
          stage.tlCacheAbs,
        ];
        if (prevTlPath && existsSync(prevTlPath) && !rangeChanged && !effectiveForceReobserve) {
          tlArgs.push('--existing', prevTlPath);
          if (prevTlCachePath && existsSync(prevTlCachePath)) {
            tlArgs.push('--history-cache', prevTlCachePath);
          }
        }
        if (effectiveMaxCommits !== null) {
          tlArgs.push('--max-commits', String(effectiveMaxCommits));
        }
        timelapseResult = runNodeScriptJson(OBSERVE_TIMELAPSE_SCRIPT, tlArgs);
      }

      const pub = await commitValidatedGeneration(stage, headFull, timelapseResult, snapMeta, effectiveMaxCommits);
      return {
        ok: true,
        command: 'refresh',
        instanceName: manifest.instanceName,
        previousCommit: manifest.lastObservedCommit,
        headCommit: headFull,
        incremental: Boolean(timelapseResult?.incremental || snapMeta?.incremental),
        unchangedFastPath: false,
        policyVersionRebuilt: policyVersionChanged,
        newCommits: timelapseResult?.newCommits ?? snapMeta?.historyWalkedCommits ?? 0,
        snapshotIncremental: Boolean(snapMeta?.incremental),
        snapshotHistoryWalkedCommits: snapMeta?.historyWalkedCommits ?? null,
        timelapseBaselineHistoryWalked: timelapseResult?.baselineHistoryWalked ?? null,
        divergenceRebuilt: timelapseResult?.divergenceRebuilt ?? false,
        shallowDeepenedRebuilt: timelapseResult?.shallowDeepenedRebuilt ?? snapshotFidelityChanged,
        rollingWindowReanchored: timelapseResult?.rollingWindowReanchored ?? false,
        ...(timelapseResult?.tagsUnavailable === true ? { tagsUnavailable: true } : {}),
        timelapseFrames: timelapseResult?.frames ?? 0,
        declaredCommitRange: pub.declaredCommitRange,
        freshness: 'fresh',
        coverage: pub.coverageSummary,
        notifyStatus: pub.notifyStatus,
        notifyHttpStatus: pub.notifyHttpStatus,
      };
    } catch (obsErr) {
      // Unified broken-state recovery path (`Codex R2-1 M9`, `Claude R2-1`):
      // if observation/git fails BEFORE committing a new generation, preserve last-good artifacts AND mark freshness `broken`!
      if (!committedGen && !markedBroken) {
        const rawMsg = obsErr instanceof Error ? obsErr.message : String(obsErr);
        const reason = `orrery refresh failed (last-good preserved): ${safeBoundaryEcho(rawMsg.slice(0, 300))}`;
        try {
          await markBrokenPreservingLastGood(reason);
        } catch {
          // best-effort broken marker
        }
      }
      throw obsErr;
    }
  } finally {
    if (stage && !committedGen) {
      try { rmSync(stage.absDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
    releaseInstanceLock(lockHandle);
  }
}

export async function runServe(args, internalOverrides = {}) {
  const { positionals, flags } = parseFlags(args);
  const rawArg = positionals[0];
  if (!rawArg) {
    throw new Error('Usage: orrery serve <instanceDir|repoPath> [--home <dir>] [--port <port>] [--bind loopback | --dev-no-auth --bind tailnet]');
  }
  const instanceDir = resolveInstanceDirFromArg(rawArg, flags);
  const manifestPath = resolve(instanceDir, 'orrery.instance.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`No orrery.instance.json found at ${manifestPath}`);
  }

  // Acquire exclusive startup lock BEFORE reading manifest through `listening.json` publication &
  // concurrent-refresh reconciliation (`Codex M5`, `Codex E5`)!
  const serveStartLock = acquireNamedLock(instanceDir, '.orrery-serve-start.lock', 'serve startup');
  let manifest;
  let started;
  let listeningUrl;
  const stateDir = resolve(instanceDir, '.orrery-state');
  const listeningJsonPath = resolve(stateDir, 'listening.json');
  const servePinPath = resolve(stateDir, 'serve-pins', `pin-${process.pid}-${randomBytes(4).toString('hex')}.json`);
  try {
    // Serialize manifest recovery + initial generation pinning under the shared `.orrery.lock` writer lock
    // so `serve` can NEVER overwrite a newer generation published by a concurrent `refresh` (`Codex M2`, `Claude`, `agy`)!
    const pinGenIds = (mf) => {
      const gids = [mf?.generationId, extractGenIdFromRelPath(mf?.snapshotPath), extractGenIdFromRelPath(mf?.timelapsePath)].filter(Boolean);
      if (gids.length > 0) {
        writeFileAtomic(servePinPath, `${JSON.stringify({ pid: process.pid, genIds: [...new Set(gids)] })}\n`);
      }
    };
    const writerLock = await acquireInstanceLockWithWait(instanceDir, 3_000);
    try {
      manifest = recoverPendingPublication(
        instanceDir,
        manifestPath,
        JSON.parse(readFileSync(manifestPath, 'utf8')),
      );
      pinGenIds(manifest);
    } finally {
      releaseInstanceLock(writerLock);
    }

    // Guard against launching a second concurrent daemon for the same instance!
    const existingListener = readListeningHint(instanceDir);
    if (existingListener && existingListener.pid !== process.pid) {
      const existingOrigin = `http://${formatUrlHost(existingListener.host)}:${existingListener.port}`;
      const liveCheck = await verifyLiveInstanceListener(existingOrigin, existingListener.daemonNonce);
      if (liveCheck.ok) {
        throw new Error(
          `orrery serve refused: ${manifest.instanceName} is already running at ${existingOrigin}/ (PID ${existingListener.pid}). Stop the existing server first.`,
        );
      }
    }

    const port = flags.has('port')
      ? parseStrictPort(flags.get('port'))
      : internalOverrides.defaultPort !== undefined
        ? internalOverrides.defaultPort
        : process.env.ORRERY_PORT
          ? parseStrictPort(process.env.ORRERY_PORT, 'ORRERY_PORT')
          : Number(manifest.port ?? 4173);
    const rawBind =
      (typeof flags.get('bind') === 'string' && flags.get('bind').trim()) ||
      process.env.ORRERY_BIND_HOST?.trim() ||
      undefined;
    const bindHost = rawBind && rawBind.toLowerCase() === 'loopback' ? '127.0.0.1' : rawBind;
    const envDev = (process.env.ORRERY_DEV_NO_AUTH || '').trim().toLowerCase();
    const devNoAuth = flags.get('dev-no-auth') === true || envDev === '1' || envDev === 'true' ? true : undefined;

    const snapshotPath = assertConfinedInsideInstanceDir(instanceDir, manifest.snapshotPath || 'snapshot.json', 'snapshotPath');
    const timelapsePath = manifest.timelapsePath
      ? assertConfinedInsideInstanceDir(instanceDir, manifest.timelapsePath, 'timelapsePath')
      : undefined;
    const editableClassifierPath = manifest.classifierPath
      ? assertConfinedInsideInstanceDir(instanceDir, manifest.classifierPath, 'classifierPath')
      : undefined;
    const committedClassifierPath = manifest.committedClassifierPath
      ? assertConfinedInsideInstanceDir(instanceDir, manifest.committedClassifierPath, 'committedClassifierPath')
      : undefined;
    let effectiveClassifierPath = editableClassifierPath;
    let initialBrokenReason;
    if (editableClassifierPath) {
      let editableValid = false;
      let editableErr = '';
      if (!existsSync(editableClassifierPath)) {
        editableErr = `required classifier file "${manifest.classifierPath}" is missing on disk`;
      } else {
        try {
          const parsedCls = JSON.parse(readFileSync(editableClassifierPath, 'utf8'));
          const chk = validateDomainClassifierSpec(parsedCls);
          if (chk.ok) editableValid = true;
          else editableErr = chk.error || 'classifier failed validation';
        } catch (err) {
          editableErr = `classifier.json is not valid JSON: ${err instanceof Error ? err.message : String(err)}`;
        }
      }
      if (!editableValid) {
        if (committedClassifierPath && existsSync(committedClassifierPath)) {
          // Preserve last-good committed classifier when editable classifier is broken/missing, while marking freshness `broken` (`Codex R2-1 M6`)!
          effectiveClassifierPath = committedClassifierPath;
          initialBrokenReason = manifest.freshnessReason || `last-good preserved: ${editableErr}`;
        } else {
          // Fail closed when required editable classifier is broken/missing and no valid committed fallback exists (`agy R2-2 M1`)!
          throw new Error(`orrery serve refused (RFC9-55 fail-closed): ${editableErr} and no committed fallback classifier exists.`);
        }
      }
    }

    started = await createConsolidatedOrreryDaemon({
      port,
      stateDir,
      ...(bindHost ? { bindHost } : {}),
      ...(devNoAuth ? { devNoAuth } : {}),
      snapshotPath,
      ...(timelapsePath && existsSync(timelapsePath) ? { timelapsePath } : {}),
      ...(effectiveClassifierPath && existsSync(effectiveClassifierPath) ? { classifierPath: effectiveClassifierPath } : {}),
      ...(initialBrokenReason ? { initialBrokenReason } : {}),
      targetRepo: manifest.targetRepoPath,
      instanceName: manifest.instanceName,
      instanceSlug: manifest.slug,
      instanceHostname: manifest.hostname,
      instanceManifestPath: manifestPath,
    });

    listeningUrl = `http://${formatUrlHost(started.daemon.host)}:${started.daemon.port}`;

    // ALWAYS rewrite .mcp.json on serve so host/port overrides or returns to manifest.port never leave a dead listener!
    const mcpOutPath = assertConfinedInsideInstanceDir(instanceDir, manifest.mcpConfigPath || '.mcp.json', 'mcpConfigPath');
    const mcpConfig = buildInstanceMcpConfig({
      instanceName: manifest.instanceName,
      baseUrl: listeningUrl,
      mcpServerEntrypoint: MCP_SERVER_SCRIPT,
      credentialPathHint: started.credentialPath,
    });
    writeFileAtomic(mcpOutPath, `${JSON.stringify(mcpConfig, null, 2)}\n`);

    // Persist listening.json (with opaque daemonNonce & devNoAuth mode) BEFORE releasing startup lock and printing banner!
    writeFileAtomic(
      listeningJsonPath,
      `${JSON.stringify({
        port: started.daemon.port,
        pid: process.pid,
        host: started.daemon.host,
        daemonNonce: started.surface.daemonNonce,
        instanceName: manifest.instanceName,
        slug: manifest.slug,
        devNoAuth: started.surface.devNoAuth,
      })}\n`,
    );

    // Re-check manifest generation immediately after publishing listening.json (`Codex M5 / R5 M4 / R2-1 M8`):
    // if a concurrent `orrery refresh` committed a newer generation while serve was starting,
    // self-reload with generationId AND verify reload acknowledgment BEFORE advertising readiness!
    const latestManifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const generationAdvanced =
      latestManifest.generationId !== manifest.generationId ||
      latestManifest.snapshotPath !== manifest.snapshotPath ||
      latestManifest.timelapsePath !== manifest.timelapsePath ||
      latestManifest.lastObservedCommit !== manifest.lastObservedCommit ||
      latestManifest.freshness !== manifest.freshness ||
      latestManifest.freshnessReason !== manifest.freshnessReason;
    if (generationAdvanced) {
      const expectedGenId = latestManifest.generationId ?? extractGenIdFromRelPath(latestManifest.snapshotPath);
      const reconRes = await postAuthenticatedJson(
        `${listeningUrl}/api/instances/refresh-notify`,
        started.credentialPath,
        {
          instanceName: manifest.instanceName,
          instanceSlug: manifest.slug,
          generationId: expectedGenId,
          headCommit: latestManifest.lastObservedCommit,
          ...(latestManifest.freshness === 'broken' ? { freshness: 'broken', freshnessReason: latestManifest.freshnessReason ?? null } : {}),
        },
        'orrery serve',
        { explicitTokenFile: true, verifyLiveness: false },
      );
      const reconCheck = validateReloadAcknowledgment(reconRes, expectedGenId, latestManifest.lastObservedCommit);
      if (!reconCheck.ok) {
        try { rmSync(listeningJsonPath, { force: true }); } catch { /* ignore */ }
        await started.close();
        throw new Error(
          `orrery serve failed to reconcile concurrent generation update during startup (status=${reconCheck.notifyStatus}, http=${reconCheck.notifyHttpStatus ?? 'none'}).`,
        );
      }
      manifest = latestManifest;
    }
  } finally {
    try { rmSync(servePinPath, { force: true }); } catch { /* ignore */ }
    releaseInstanceLock(serveStartLock);
  }

  if (started.surface.devNoAuth) {
    process.stdout.write(
      [
        `${manifest.instanceName} dev server listening at ${listeningUrl}/ (dev-no-auth; SEC-5 + SEC-3 enforced)`,
        `target repo: ${manifest.targetRepoPath} (${manifest.lastObservedCommit?.slice(0, 12) ?? 'unknown'})`,
        `instance dir: ${instanceDir}`,
        '',
      ].join('\n'),
    );
  } else {
    process.stdout.write(
      [
        `${manifest.instanceName} daemon listening at ${listeningUrl}/ (SEC-1 / @syzygy/http-host)`,
        `target repo: ${manifest.targetRepoPath} (${manifest.lastObservedCommit?.slice(0, 12) ?? 'unknown'})`,
        `instance dir: ${instanceDir}`,
        `machine credential at: ${started.credentialPath}`,
        `browser bootstrap token at: ${started.bootstrapTokenPath}`,
        'credential values are never printed; submit browser-bootstrap.token via POST /api/auth/session (or restart with --dev-no-auth for local loopback).',
        '',
      ].join('\n'),
    );
  }

  const cleanupPortFile = () => {
    try {
      // Only remove listening.json if owned by this process PID & daemonNonce so a newer server's hints are never clobbered.
      if (existsSync(listeningJsonPath)) {
        const current = JSON.parse(readFileSync(listeningJsonPath, 'utf8'));
        if (current?.pid !== process.pid || current?.daemonNonce !== started.surface.daemonNonce) return;
        rmSync(listeningJsonPath, { force: true });
      }
    } catch {
      // best-effort cleanup
    }
  };

  await closeOnSignal(
    {
      close: async () => {
        cleanupPortFile();
        await started.close();
      },
    },
    {
      onSignal: (signal, listener) => { process.on(signal, listener); },
      announce: (signal) => { process.stdout.write(`${manifest.instanceName}: ${signal} received, shutting down\n`); },
      closeFailed: (cause) => {
        process.stderr.write(`${manifest.instanceName}: close failed: ${cause instanceof Error ? cause.message : String(cause)}\n`);
      },
    },
  );
}

/**
 * One-shot `orrery <repoPath>` / `orrery open <repoPath>`:
 * Resolves a collision-safe instance directory outside the target repo (`$ORRERY_HOME` / XDG default),
 * runs `init` on first sight or idempotent `refresh` when already present, and launches `serve`
 * on a free loopback port (unless `--no-serve` is passed).
 */
export async function runOpen(args) {
  const { positionals, flags } = parseFlags(args);
  const rawRepoPath = positionals[0] || '.';
  const maxCommits = parseOptionalMaxCommits(flags);
  const noServe = flags.get('no-serve') === true;

  const repoCheck = verifyGitRepoHead(rawRepoPath);
  if (!repoCheck.ok) {
    throw new Error(`orrery open failed closed (SEC-3/REQ-016): ${repoCheck.error}`);
  }
  const { realRepo, realToplevel } = repoCheck;
  const rawOutDir = typeof flags.get('out') === 'string' && flags.get('out').trim() ? resolve(flags.get('out').trim()) : null;
  const explicitSlug = typeof flags.get('slug') === 'string' ? flags.get('slug') : undefined;

  let instanceDir;
  let alreadyInitialized;
  let collisionDisambiguated = false;
  let resolvedSlug = explicitSlug;

  if (rawOutDir) {
    instanceDir = rawOutDir;
    const existingTarget = readTargetRepoAtInstanceDir(instanceDir);
    if (existingTarget !== null && existingTarget !== realToplevel) {
      throw new Error(
        `orrery open refused: ${instanceDir} already tracks a different repository (${existingTarget}). Choose another --out directory.`,
      );
    }
    alreadyInitialized = existingTarget === realToplevel;
  } else {
    const orreryHome = resolveOrreryHomeDir(flags);
    const loc = resolveManagedInstanceLocation({
      orreryHome,
      realToplevel,
      ...(explicitSlug ? { explicitSlug } : {}),
      readTargetRepoPathAt: readTargetRepoAtInstanceDir,
    });
    instanceDir = resolve(loc.instanceDir);
    alreadyInitialized = loc.alreadyInitialized;
    collisionDisambiguated = loc.collisionDisambiguated;
    if (collisionDisambiguated) {
      resolvedSlug = loc.projectSlug;
    }
  }

  // SEC-4 fail-closed containment check unconditionally (catches --out OR --home/$ORRERY_HOME inside any Git worktree; `Codex E3`, `agy E-5`).
  assertOutsideGitWorkTree(instanceDir, realToplevel, 'orrery open', { forbidAnyGitWorkTree: true });
  assertOutsideGitWorkTree(instanceDir, realRepo, 'orrery open');

  // Fail fast BEFORE observing/mutating if an already-running daemon conflicts with explicit `--port`, `--bind`, or `--dev-no-auth` (`Claude A2`, `agy R5 M-1`).
  if (!noServe && alreadyInitialized) {
    const preExisting = readListeningHint(instanceDir);
    if (preExisting && preExisting.pid !== process.pid) {
      const preOrigin = `http://${formatUrlHost(preExisting.host)}:${preExisting.port}`;
      const preCheck = await verifyLiveInstanceListener(preOrigin, preExisting.daemonNonce);
      if (preCheck.ok) {
        assertNoRunningFlagConflict(flags, preExisting, preOrigin, instanceDir);
      }
    }
  }

  let prepResult;
  let action;
  if (alreadyInitialized && flags.get('force') !== true) {
    // Refuse silently ignored init-only flags on an existing instance unless `--force` is passed (`Claude R2-1`)!
    const existingManifestPath = resolve(instanceDir, 'orrery.instance.json');
    if (existsSync(existingManifestPath)) {
      let existingM = null;
      try {
        existingM = JSON.parse(readFileSync(existingManifestPath, 'utf8'));
      } catch {
        // Let refresh report malformed manifest
      }
      if (flags.has('classifier')) {
        throw new Error(
          `orrery open refused: instance ${instanceDir} already exists; pass --force to replace its classifier with --classifier.`,
        );
      }
      if (typeof flags.get('name') === 'string' && existingM && flags.get('name').trim() !== String(existingM.projectName || '')) {
        throw new Error(
          `orrery open refused: instance ${instanceDir} already exists with name "${existingM.projectName}"; pass --force to update --name.`,
        );
      }
      if (typeof flags.get('hostname') === 'string' && existingM && flags.get('hostname').trim() !== String(existingM.hostname || '')) {
        throw new Error(
          `orrery open refused: instance ${instanceDir} already exists with hostname "${existingM.hostname}"; pass --force to update --hostname.`,
        );
      }
    }
    action = 'refreshed';
    const refreshArgs = [instanceDir];
    if (maxCommits !== null) refreshArgs.push('--max-commits', String(maxCommits));
    if (flags.get('no-timelapse') === true) refreshArgs.push('--no-timelapse');
    prepResult = await runRefresh(refreshArgs, { enableTimelapse: flags.get('no-timelapse') !== true });
    if (!prepResult.ok) {
      throw new Error(`orrery open refresh failed: ${prepResult.error || 'unknown error'}`);
    }
  } else {
    action = 'initialized';
    const initArgs = [realToplevel, '--out', instanceDir];
    if (resolvedSlug) initArgs.push('--slug', resolvedSlug);
    if (typeof flags.get('classifier') === 'string') {
      initArgs.push('--classifier', String(flags.get('classifier')));
    } else if (alreadyInitialized) {
      // Preserve an adopted classifier across `orrery open --force` unless caller explicitly passes `--classifier`.
      try {
        const prevManifestPath = resolve(instanceDir, 'orrery.instance.json');
        if (existsSync(prevManifestPath)) {
          const prevM = JSON.parse(readFileSync(prevManifestPath, 'utf8'));
          if (prevM?.classifierAdoptionStatus === 'adopted' && prevM?.classifierPath) {
            const prevCls = assertConfinedInsideInstanceDir(instanceDir, prevM.classifierPath, 'classifierPath');
            if (existsSync(prevCls)) initArgs.push('--classifier', prevCls);
          }
        }
      } catch {
        // Proceed with bootstrap if previous manifest unreadable
      }
    }
    if (typeof flags.get('hostname') === 'string') initArgs.push('--hostname', String(flags.get('hostname')));
    if (typeof flags.get('name') === 'string') initArgs.push('--name', String(flags.get('name')));
    if (flags.has('port')) initArgs.push('--port', String(flags.get('port')));
    else initArgs.push('--port', '0');
    if (maxCommits !== null) initArgs.push('--max-commits', String(maxCommits));
    if (flags.get('no-timelapse') === true) initArgs.push('--no-timelapse');
    if (flags.get('force') === true) initArgs.push('--force');
    prepResult = await runInit(initArgs);
  }

  if (noServe) {
    return {
      ...prepResult,
      ok: true,
      command: 'open',
      action,
      served: false,
      instanceDir,
      collisionDisambiguated,
    };
  }

  // Repeat `orrery <repo>` while this instance is already serving refreshes the live daemon, prints
  // the existing address, and exits 0 cleanly — UNLESS caller explicitly requested a conflicting
  // `--port` or `--bind` (`Claude Microservices A2`) or forced re-init reload failed (`Codex M4`)!
  const existingListener = readListeningHint(instanceDir);
  if (existingListener && existingListener.pid !== process.pid) {
    const existingOrigin = `http://${formatUrlHost(existingListener.host)}:${existingListener.port}`;
    const liveCheck = await verifyLiveInstanceListener(existingOrigin, existingListener.daemonNonce);
    if (liveCheck.ok) {
      assertNoRunningFlagConflict(flags, existingListener, existingOrigin, instanceDir);
      if (prepResult?.notifyStatus && prepResult.notifyStatus !== 'notified') {
        throw new Error(
          `orrery open refused to claim readiness: existing daemon at ${existingOrigin}/ (PID ${existingListener.pid}) did not confirm reload (notifyStatus=${prepResult.notifyStatus}).`,
        );
      }
      process.stdout.write(
        `${existingListener.instanceName || instanceDir} is already serving at ${existingOrigin}/ (PID ${existingListener.pid}; ${action}).\n`,
      );
      return {
        ...prepResult,
        ok: true,
        command: 'open',
        action,
        served: true,
        alreadyRunning: true,
        url: `${existingOrigin}/`,
        instanceDir,
        collisionDisambiguated,
      };
    }
  }

  const serveArgs = [instanceDir];
  if (flags.has('port')) serveArgs.push('--port', String(flags.get('port')));
  if (typeof flags.get('bind') === 'string') serveArgs.push('--bind', String(flags.get('bind')));
  if (flags.get('dev-no-auth') === true) serveArgs.push('--dev-no-auth');

  // Default to ephemeral free loopback port (0) unless caller explicitly requested --port or ORRERY_PORT.
  await runServe(serveArgs, { defaultPort: process.env.ORRERY_PORT ? undefined : 0 });
  return { ok: true, command: 'open', action, served: true, instanceDir };
}

export function runList(args) {
  const { flags } = parseFlags(args);
  const orreryHome = resolveOrreryHomeDir(flags);
  const instances = [];
  if (existsSync(orreryHome)) {
    for (const entry of readdirSync(orreryHome).sort()) {
      const dir = resolve(orreryHome, entry);
      const manifestPath = resolve(dir, 'orrery.instance.json');
      if (!existsSync(manifestPath)) continue;
      try {
        const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
        instances.push({
          instanceName: m.instanceName,
          slug: m.slug,
          instanceDir: dir,
          targetRepoPath: m.targetRepoPath,
          lastObservedCommit: m.lastObservedCommit,
          observedAt: m.observedAt,
          freshness: m.freshness,
          declaredCommitRange: m.declaredCommitRange ?? null,
        });
      } catch {
        // Ignore malformed non-instance subdirectories.
      }
    }
  }
  return { ok: true, command: 'list', orreryHome, count: instances.length, instances };
}

export function runStatus(args) {
  const { positionals, flags } = parseFlags(args);
  const rawArg = positionals[0] || '.';
  const instanceDir = resolveInstanceDirFromArg(rawArg, flags);
  const manifestPath = resolve(instanceDir, 'orrery.instance.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`No Orrery instance found for "${rawArg}" (checked ${manifestPath}). Run \`orrery ${rawArg}\` to initialize.`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const repoCheck = verifyGitRepoHead(manifest.targetRepoPath);
  const behindHead = repoCheck.ok && manifest.lastObservedCommit !== repoCheck.headFull;
  return {
    ok: true,
    command: 'status',
    instanceDir,
    instanceName: manifest.instanceName,
    slug: manifest.slug,
    targetRepoPath: manifest.targetRepoPath,
    lastObservedCommit: manifest.lastObservedCommit,
    currentRepoHead: repoCheck.ok ? repoCheck.headFull : null,
    upToDateWithHead: repoCheck.ok ? !behindHead : false,
    repoReadable: repoCheck.ok,
    freshness: manifest.freshness,
    declaredCommitRange: manifest.declaredCommitRange ?? null,
    observedAt: manifest.observedAt,
  };
}

export async function runPr(argv) {
  const { positionals, flags } = parseFlags(argv);
  const rawArg = positionals[0];
  if (!rawArg) {
    throw new Error(
      'Usage: orrery pr <instanceDir|repoPath> --base <ref> --head <ref> [--lcov <path>] [--title <title>] [--number <n>] [--url <url>] [--notify-url <url>] [--token-file <path>] [--out <path>]',
    );
  }
  const instanceDir = resolveInstanceDirFromArg(rawArg, flags);
  const manifestPath = resolve(instanceDir, 'orrery.instance.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`No orrery.instance.json found at ${manifestPath}`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const baseRef = typeof flags.get('base') === 'string' ? flags.get('base') : 'main';
  const headRef = typeof flags.get('head') === 'string' ? flags.get('head') : 'HEAD';
  const lcovPath = typeof flags.get('lcov') === 'string' ? resolve(flags.get('lcov')) : null;
  const rawLcov = lcovPath ? readFileSync(lcovPath, 'utf8') : undefined;
  const prNumber = flags.has('number') ? parsePositiveInt(flags.get('number'), '--number') : undefined;
  const title = typeof flags.get('title') === 'string' ? flags.get('title') : undefined;
  const externalUrl = typeof flags.get('url') === 'string' ? flags.get('url') : undefined;

  // SEC-4 fail-closed check on `orrery pr --out <path>` BEFORE running git diff or writing files!
  const prOutPath = typeof flags.get('out') === 'string' ? resolve(flags.get('out')) : null;
  if (prOutPath) {
    assertOutsideGitWorkTree(prOutPath, manifest.targetRepoPath, 'orrery pr');
  }

  const prInput = observeGitPullRequest(manifest.targetRepoPath, {
    baseRef,
    headRef,
    ...(Number.isInteger(prNumber) && prNumber > 0 ? { number: prNumber } : {}),
    ...(title ? { title } : {}),
    ...(externalUrl ? { externalUrl } : {}),
    ...(rawLcov ? { coverage: { format: 'lcov', rawLcov, sourceLabel: `CLI LCOV (${lcovPath})` } } : {}),
  });

  const snapshotPath = assertConfinedInsideInstanceDir(instanceDir, manifest.snapshotPath || 'snapshot.json', 'snapshotPath');
  let snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  const classifierPath = manifest.classifierPath
    ? assertConfinedInsideInstanceDir(instanceDir, manifest.classifierPath, 'classifierPath')
    : null;
  const classifier = classifierPath && existsSync(classifierPath) ? JSON.parse(readFileSync(classifierPath, 'utf8')) : null;

  // REQ-orrery-map-surface-019 (`Codex E8`): if loaded snapshot revision differs from PR mergeBaseSha,
  // observe a clean read-only transient target-branch snapshot at mergeBaseSha so blast-radius callers
  // reflect the exact target-branch geography!
  const loadedRev = String(manifest.lastObservedCommit || snapshot.evaluation?.snapshotRevision || '');
  const targetMergeBase = prInput.metadata.mergeBaseSha || prInput.metadata.baseSha || '';
  let snapshotRevisionMatch = Boolean(loadedRev && targetMergeBase && revisionsMatchStrict(loadedRev, targetMergeBase));
  let snapshotRevisionNote = null;
  const transientBasePath = resolve(instanceDir, '.orrery-state', `pr-base-${process.pid}-${randomBytes(4).toString('hex')}.json`);
  if (!snapshotRevisionMatch && targetMergeBase) {
    try {
      mkdirSync(dirname(transientBasePath), { recursive: true });
      runNodeScriptJson(OBSERVE_SCRIPT, [
        manifest.targetRepoPath,
        transientBasePath,
        manifest.slug,
        manifest.projectName,
        '--rev',
        targetMergeBase,
      ]);
      snapshot = JSON.parse(readFileSync(transientBasePath, 'utf8'));
      snapshotRevisionMatch = true;
    } catch {
      snapshotRevisionNote = `Target merge-base (${targetMergeBase.slice(0, 12)}) could not be observed transiently; compiled against loaded snapshot (${loadedRev.slice(0, 12) || 'unknown'}).`;
    } finally {
      try { rmSync(transientBasePath, { force: true }); } catch { /* ignore */ }
    }
  }

  const baseProj = projectCity(snapshot, { viewId: 'home-capability', lensId: 'architecture', includeDocs: true, includeVaults: true });
  const compiled = compilePullRequestDiff(snapshot, baseProj, prInput, {
    classifier,
    targetRevisionStatus: !targetMergeBase ? 'unspecified' : snapshotRevisionMatch ? 'matched' : 'mismatch',
    targetRevisionNote: snapshotRevisionNote,
  });

  if (prOutPath) {
    writeFileAtomic(prOutPath, JSON.stringify(compiled, null, 2) + '\n');
  }

  // Single canonical SEC-5-screened PR payload shared with daemon storage (`Codex Simplification #3`, `Claude A8`, `Codex E6`).
  const screenedTransportPayload = sanitizePullRequestInput(prInput, compiled, snapshot);

  let pushed = false;
  let notifyStatus = 'not-requested';
  let daemonTargetRevisionMatch = null;
  let daemonTargetRevisionNote = null;
  const rawNotifyUrl = typeof flags.get('notify-url') === 'string' ? flags.get('notify-url').trim() : null;
  if (rawNotifyUrl) {
    const targetUrl = normalizeNotifyUrl(rawNotifyUrl, '/api/prs', 'orrery pr');
    const explicitTokenFile = typeof flags.get('token-file') === 'string';
    const tokenFile = explicitTokenFile
      ? resolve(flags.get('token-file'))
      : resolve(instanceDir, '.orrery-state', CREDENTIAL_FILE_NAME);
    const postRes = await postAuthenticatedJson(targetUrl, tokenFile, screenedTransportPayload, 'orrery pr', { explicitTokenFile });
    pushed = postRes.ok;
    if (postRes.ok && postRes.responseBody && typeof postRes.responseBody === 'object') {
      if (typeof postRes.responseBody.targetRevisionMatch === 'boolean') {
        daemonTargetRevisionMatch = postRes.responseBody.targetRevisionMatch;
      }
      if (typeof postRes.responseBody.targetRevisionNote === 'string') {
        daemonTargetRevisionNote = postRes.responseBody.targetRevisionNote;
      }
    }
    notifyStatus = postRes.ok
      ? `pushed:${postRes.notifyHttpStatus}`
      : postRes.notifyHttpStatus !== null
        ? `failed:${postRes.notifyHttpStatus}`
        : postRes.notifyStatus;
  }

  const ok = !rawNotifyUrl || pushed;
  return {
    ok,
    id: compiled.id,
    metadata: compiled.metadata,
    summary: compiled.summary,
    ...(compiled.summary.parseFailureCount ? { parseFailureCount: compiled.summary.parseFailureCount } : {}),
    snapshotRevisionMatch,
    ...(snapshotRevisionNote ? { snapshotRevisionNote } : {}),
    ...(daemonTargetRevisionMatch !== null ? { daemonTargetRevisionMatch } : {}),
    ...(daemonTargetRevisionNote ? { daemonTargetRevisionNote } : {}),
    pushed,
    notifyStatus,
  };
}

function printUsage(stream = process.stdout) {
  stream.write(
    [
      'Orrery — Deterministic 3D/Tabular Codebase City CLI (SEC-1/SEC-3/SEC-4/SEC-5)',
      '',
      'One-shot usage (authenticated loopback default; pass --dev-no-auth for frictionless local dev):',
      '  orrery <repoPath> [--dev-no-auth] [--port <port>] [--bind loopback | --dev-no-auth --bind tailnet] [--max-commits <N>] [--no-timelapse] [--no-serve]',
      '  orrery open <repoPath> [--out <dir>] [--home <dir>] [--slug <slug>] [--name <title>] [--port <port>] [--bind loopback | --dev-no-auth --bind tailnet] [--dev-no-auth] [--classifier <path>] [--hostname <host>] [--max-commits <N>] [--no-timelapse] [--no-serve] [--force]',
      '',
      'Subcommands:',
      '  orrery init <repoPath> [--out <dir>] [--home <dir>] [--slug <slug>] [--name <title>] [--port <port>] [--classifier <path>] [--hostname <host>] [--max-commits <N>] [--no-timelapse] [--force]',
      '  orrery refresh <instanceDir|repoPath> [--home <dir>] [--notify-url <url>] [--token-file <path>] [--max-commits <N>] [--no-timelapse] [--force]',
      '  orrery serve <instanceDir|repoPath> [--home <dir>] [--port <port>] [--bind loopback | --dev-no-auth --bind tailnet] [--dev-no-auth]',
      '  orrery pr <instanceDir|repoPath> --base <ref> --head <ref> [--lcov <path>] [--title <title>] [--number <n>] [--url <url>] [--notify-url <url>] [--token-file <path>] [--out <path>]',
      '  orrery list [--home <dir>]',
      '  orrery status <instanceDir|repoPath> [--home <dir>]',
      '',
      'State directory defaults to $ORRERY_HOME, $XDG_DATA_HOME/orrery, or ~/.local/share/orrery (always outside target repo).',
      '',
    ].join('\n'),
  );
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isExecutedDirectly()) {
  const argv = process.argv.slice(2);
  const [first, ...rest] = argv;
  (async () => {
    const wantsHelp = !first || first === 'help' || argv.includes('--help') || argv.includes('-h');
    if (wantsHelp) {
      printUsage(process.stdout);
      return;
    }
    if (first === '--version' || first === '-v') {
      process.stdout.write('orrery-cli 1.5.0 (orrery-map-surface v1.5)\n');
      return;
    }
    if (first === 'init') {
      const summary = await runInit(rest);
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    } else if (first === 'refresh') {
      const summary = await runRefresh(rest);
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
      if (!summary.ok) process.exitCode = 1;
    } else if (first === 'serve') {
      await runServe(rest);
    } else if (first === 'pr') {
      const summary = await runPr(rest);
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
      if (!summary.ok) process.exitCode = 1;
    } else if (first === 'open') {
      const summary = await runOpen(rest);
      if (summary && summary.served === false) {
        process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
      }
    } else if (first === 'list') {
      const summary = runList(rest);
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    } else if (first === 'status') {
      const summary = runStatus(rest);
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    } else {
      // Shorthand one-shot supporting both `orrery <repoPath> [flags]` and `orrery [flags] <repoPath>`!
      const summary = await runOpen(argv);
      if (summary && summary.served === false) {
        process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
      }
    }
  })().catch((err) => {
    process.stderr.write(`${safeBoundaryEcho(err instanceof Error ? err.message : String(err))}\n`);
    process.exit(1);
  });
}
