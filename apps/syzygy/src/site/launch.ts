// `syzygy site launch`: pin a project at one revision (or explicit plain folder),
// verify output-directory safety, count uncommitted files without running Git clean filters,
// compare remote drift without running repo uploadpack/sshCommand, and write capture.json and assets/.
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { sha256 } from '@syzygy/support';
import { resolvePathIntent } from '../path-intent.js';
import {
  SITE_CONTRACT_VERSION,
  authorizeSiteWriteRoot,
  findEnclosingGitRepo,
  isWithinPath,
  parseGitHubRepo,
  readBoundedJsonFile,
  validateCaptureRecord,
  writeSiteFileAtomic,
  writeSiteJsonAtomic,
  type CaptureRecord,
} from './contract.js';
import {
  isCredentialPath,
  readGitObjectSizesBatch,
  runAsyncCommand,
  runGit,
  runIsolatedHttpsLsRemote,
} from './project-read.js';
import {
  hasSecretInRecord,
  screenCaptureMetadata,
  screenDiagnostic,
  screenPublishedText,
} from './screen.js';
import { SITE_STYLE_CSS, renderShellTemplate } from './shell.js';

export interface LaunchOptions {
  readonly project: string;
  readonly out: string;
  readonly tool?: string;
  readonly provider?: string;
  readonly allowBehind?: boolean;
  readonly allowFolder?: boolean;
  readonly noRemote?: boolean;
  readonly now?: () => string;
}

export type LaunchResult =
  | {
      readonly ok: true;
      readonly capture: CaptureRecord;
      readonly outDir: string;
      readonly filesWritten: readonly string[];
    }
  | {
      readonly ok: false;
      readonly exitCode: 2;
      readonly code:
        | 'invalid-metadata'
        | 'invalid-project-path'
        | 'invalid-out-path'
        | 'out-inside-project'
        | 'out-contains-project'
        | 'out-inside-git-repo'
        | 'out-not-compatible'
        | 'folder-requires-consent'
        | 'behind-remote'
        | 'git-error';
      readonly message: string;
      readonly behindRemote?: number;
    };

const COMMIT_HEX = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;
const HASH_CHUNK_BYTES = 64 * 1024;
const SAFE_HTTPS_URL_RE = /^https:\/\/[^\s]+$/iu;

type Probe = 'absent' | 'directory' | 'file' | 'symlink' | 'other' | { readonly unreadable: string };

function probe(target: string): Probe {
  try {
    const stats = fs.lstatSync(target);
    if (stats.isSymbolicLink()) return 'symlink';
    return stats.isDirectory() ? 'directory' : stats.isFile() ? 'file' : 'other';
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code ?? 'unknown-error';
    return code === 'ENOENT' || code === 'ENOTDIR' ? 'absent' : { unreadable: `${target} (${code})` };
  }
}

function isSafeNonGitHubHttpsRemoteUrl(remoteUrl: string): boolean {
  if (!SAFE_HTTPS_URL_RE.test(remoteUrl) || remoteUrl.includes('@') || remoteUrl.includes('\0')) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(remoteUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '' || parsed.hostname === '') {
    return false;
  }
  if (parsed.hostname.toLowerCase() === 'github.com') {
    // Rejected GitHub URLs (e.g., traversal segments) must not fall through to ls-remote.
    return false;
  }
  const rawSegments = parsed.pathname.split('/');
  if (rawSegments.some((seg) => seg === '..')) return false;
  return true;
}

function hashRegularFileAsGitBlob(filePath: string, expectedSize: number, algo: 'sha1' | 'sha256'): string | null {
  let fd: number;
  try {
    fd = fs.openSync(filePath, 'r');
  } catch {
    return null;
  }
  try {
    const fstats = fs.fstatSync(fd);
    if (!fstats.isFile() || fstats.size !== expectedSize) return null;
    const hash = createHash(algo);
    hash.update(`blob ${expectedSize}\0`);
    const buf = Buffer.allocUnsafe(Math.min(HASH_CHUNK_BYTES, Math.max(1, expectedSize)));
    let totalRead = 0;
    for (;;) {
      const bytesRead = fs.readSync(fd, buf, 0, buf.length, null);
      if (bytesRead === 0) break;
      totalRead += bytesRead;
      if (totalRead > expectedSize) return null;
      hash.update(bytesRead === buf.length ? buf : buf.subarray(0, bytesRead));
    }
    if (totalRead !== expectedSize) return null;
    return hash.digest('hex');
  } catch {
    return null;
  } finally {
    try {
      fs.closeSync(fd);
    } catch {
      // Ignore close error.
    }
  }
}

/**
 * Filter-proof count of uncommitted (untracked non-ignored + staged + unstaged modified/deleted) files.
 * Never calls `git status`, so repository `.git/config` `filter.*.clean` commands can never execute (SEC-3).
 * Never opens credential-bearing paths; if any tracked credential file has matching type, mode, and size
 * so content comparison was skipped without opening, returns `count: null` (unknown) instead of guessing.
 */
async function countUncommittedFiles(
  repoRoot: string,
  headSha: string,
): Promise<
  | { readonly ok: true; readonly count: number | null; readonly unmeasuredCredentialCount: number }
  | { readonly ok: false; readonly error: string }
> {
  const changedSet = new Set<string>();

  // 1. Untracked non-ignored files.
  const othersRes = await runGit(repoRoot, ['ls-files', '--others', '--exclude-standard', '-z']);
  if (othersRes.code !== 0) {
    return {
      ok: false,
      error: screenDiagnostic(othersRes.stderr, 'git ls-files --others failed'),
    };
  }
  for (const relPath of othersRes.stdout.split('\0')) {
    if (relPath.length > 0) changedSet.add(relPath);
  }

  // 2. Staged changes relative to HEAD (index-only; never reads working tree or clean filters).
  const cachedRes = await runGit(repoRoot, [
    'diff-index',
    '--cached',
    '--name-only',
    '-z',
    '--no-ext-diff',
    '--no-textconv',
    headSha,
  ]);
  if (cachedRes.code !== 0) {
    return {
      ok: false,
      error: screenDiagnostic(cachedRes.stderr, 'git diff-index --cached failed'),
    };
  }
  for (const relPath of cachedRes.stdout.split('\0')) {
    if (relPath.length > 0) changedSet.add(relPath);
  }

  // 3. Working-tree modifications compared directly against index blob sizes/OIDs in Node (zero clean filters,
  // and zero disk opens on credential-bearing paths).
  const stageRes = await runGit(repoRoot, ['ls-files', '--stage', '-z']);
  if (stageRes.code !== 0) {
    return {
      ok: false,
      error: screenDiagnostic(stageRes.stderr, 'git ls-files --stage failed'),
    };
  }

  // Respect repo-local `core.filemode=false` (pure local config read).
  const fileModeRes = await runGit(repoRoot, ['config', '--local', '--bool', '--get', 'core.filemode']);
  const checkExecBit = fileModeRes.code !== 0 || fileModeRes.stdout.trim() !== 'false';

  const dirContainedCache = new Map<string, boolean>();
  const isParentDirContained = (absParent: string): boolean => {
    const cached = dirContainedCache.get(absParent);
    if (cached !== undefined) return cached;
    const intent = resolvePathIntent(absParent);
    const ok = intent.resolved && isWithinPath(repoRoot, intent.realPath);
    dirContainedCache.set(absParent, ok);
    return ok;
  };

  interface RegularStageEntry {
    readonly relPath: string;
    readonly absPath: string;
    readonly mode: '100644' | '100755';
    readonly oid: string;
  }
  const regularEntries: RegularStageEntry[] = [];
  const regularOids: string[] = [];

  for (const entry of stageRes.stdout.split('\0')) {
    if (entry.length === 0) continue;
    const tab = entry.indexOf('\t');
    if (tab < 0) continue;
    const relPath = entry.slice(tab + 1);
    if (relPath.length === 0) continue;
    const headerParts = entry.slice(0, tab).split(' ');
    if (headerParts.length !== 3) continue;
    const mode = headerParts[0]!;
    const oid = headerParts[1]!;
    const stage = headerParts[2]!;

    // Any unmerged stage entry counts as uncommitted.
    if (stage !== '0') {
      changedSet.add(relPath);
      continue;
    }
    if (changedSet.has(relPath)) continue;

    const absPath = path.resolve(repoRoot, relPath);
    if (!isWithinPath(repoRoot, absPath) || !isParentDirContained(path.dirname(absPath))) {
      changedSet.add(relPath);
      continue;
    }

    if (mode === '100644' || mode === '100755') {
      regularEntries.push({ relPath, absPath, mode, oid });
      regularOids.push(oid);
      continue;
    }

    let stats: fs.Stats;
    try {
      stats = fs.lstatSync(absPath);
    } catch {
      changedSet.add(relPath);
      continue;
    }

    if (mode === '160000') {
      // Gitlink (submodule): mark uncommitted only if its directory is missing.
      if (!stats.isDirectory()) changedSet.add(relPath);
      continue;
    }

    const algo: 'sha1' | 'sha256' = oid.length === 64 ? 'sha256' : 'sha1';

    if (mode === '120000') {
      if (!stats.isSymbolicLink()) {
        changedSet.add(relPath);
        continue;
      }
      try {
        const linkBytes = fs.readlinkSync(absPath, 'buffer');
        const digest = createHash(algo).update(`blob ${linkBytes.length}\0`).update(linkBytes).digest('hex');
        if (digest !== oid) changedSet.add(relPath);
      } catch {
        changedSet.add(relPath);
      }
    }
  }

  // Pre-fetch tracked blob object sizes in ONE batched object-DB call (zero working-tree opens).
  const sizeRes = await readGitObjectSizesBatch(repoRoot, regularOids);
  if (!sizeRes.ok) {
    return { ok: false, error: sizeRes.error };
  }

  let unmeasuredCredentialCount = 0;

  for (let i = 0; i < regularEntries.length; i += 1) {
    const { relPath, absPath, mode, oid } = regularEntries[i]!;
    if (changedSet.has(relPath)) continue;

    let stats: fs.Stats;
    try {
      stats = fs.lstatSync(absPath);
    } catch {
      changedSet.add(relPath);
      continue;
    }
    if (!stats.isFile()) {
      changedSet.add(relPath);
      continue;
    }
    if (checkExecBit) {
      const isExec = (stats.mode & 0o100) !== 0;
      if (isExec !== (mode === '100755')) {
        changedSet.add(relPath);
        continue;
      }
    }
    const objectSize = sizeRes.sizes.get(oid);
    if (objectSize === undefined || stats.size !== objectSize) {
      changedSet.add(relPath);
      continue;
    }
    // NEVER open credential-bearing files on disk (SEC-5 / site-contract):
    // absence, type mismatch, exec-bit mismatch, and size mismatch are checked strictly via lstatSync above.
    // Because same-size content edits cannot be measured without opening, mark the exact total unknown (`null`).
    if (isCredentialPath(relPath)) {
      unmeasuredCredentialCount += 1;
      continue;
    }
    const algo: 'sha1' | 'sha256' = oid.length === 64 ? 'sha256' : 'sha1';
    const digest = hashRegularFileAsGitBlob(absPath, stats.size, algo);
    if (digest === null || digest !== oid) {
      changedSet.add(relPath);
    }
  }

  return {
    ok: true,
    count: unmeasuredCredentialCount > 0 ? null : changedSet.size,
    unmeasuredCredentialCount,
  };
}

async function countCommitsLocallyBehind(repoRoot: string, headSha: string, targetSha: string): Promise<number | null> {
  if (targetSha === headSha) return 0;
  const hasLocal = await runGit(repoRoot, ['cat-file', '-e', `${targetSha}^{commit}`]);
  if (hasLocal.code !== 0) return null;
  const revList = await runGit(repoRoot, ['rev-list', '--count', `${headSha}..${targetSha}`]);
  if (revList.code === 0 && /^[0-9]+$/u.test(revList.stdout.trim())) {
    return Number.parseInt(revList.stdout.trim(), 10);
  }
  return null;
}

/**
 * Pure local remote-default-branch tracking check: never contacts any remote and executes no repo config commands.
 * Compares strictly against `refs/remotes/origin/HEAD` (never an unrelated branch `@{upstream}`).
 * Returns a strictly positive behind count when local `origin/HEAD` already proves HEAD is behind,
 * or `'unknown'` otherwise (never falsely reporting 0 without querying the remote).
 */
async function countStrictlyBehindLocalTrackingRef(
  repoRoot: string,
  headSha: string,
): Promise<number | 'unknown'> {
  const refRes = await runGit(repoRoot, ['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/HEAD^{commit}']);
  const defaultBranchSha = refRes.stdout.trim();
  if (refRes.code !== 0 || !COMMIT_HEX.test(defaultBranchSha)) return 'unknown';
  if (defaultBranchSha === headSha) return 'unknown';
  const revList = await runGit(repoRoot, ['rev-list', '--count', `${headSha}..${defaultBranchSha}`]);
  if (revList.code === 0 && /^[0-9]+$/u.test(revList.stdout.trim())) {
    const behind = Number.parseInt(revList.stdout.trim(), 10);
    if (behind > 0) return behind;
  }
  return 'unknown';
}

/**
 * Uploadpack/SSH/config-proof remote drift comparison (SEC-3):
 * - Reads `remote.origin.url` via local config only.
 * - Uses `gh api` for strict GitHub URLs (never runs `git ls-remote origin`).
 * - Runs isolated `runIsolatedHttpsLsRemote` ONLY for non-GitHub `https://` URLs from a neutral
 *   non-repo cwd so `<repoRoot>/.git/config` (`http.proxy`, `url.*.insteadOf`, `protocol.ext.allow`)
 *   is NEVER read.
 * - Never invokes `git ls-remote` on remote names (`origin`), `file://`, `ssh://`, `ext::`, or local paths.
 */
async function computeBehindRemote(
  repoRoot: string,
  headSha: string,
  noRemote: boolean,
): Promise<number | 'unknown'> {
  if (noRemote) return 'unknown';

  const urlRes = await runGit(repoRoot, ['config', '--local', '--get', 'remote.origin.url']);
  if (urlRes.code !== 0) return 'unknown';
  const remoteUrl = urlRes.stdout.trim();
  if (remoteUrl.length === 0) return 'unknown';

  // 1. GitHub URLs: query via `gh api` (zero `git ls-remote`, zero sshCommand/uploadpack).
  const ghRepo = parseGitHubRepo(remoteUrl);
  if (ghRepo !== null) {
    const compare = await runAsyncCommand(
      'gh',
      ['api', `repos/${ghRepo.owner}/${ghRepo.repo}/compare/${headSha}...HEAD`, '--jq', '.ahead_by'],
      repoRoot,
    );
    if (compare.code === 0 && /^[0-9]+$/u.test(compare.stdout.trim())) {
      return Number.parseInt(compare.stdout.trim(), 10);
    }
    const remoteHead = await runAsyncCommand(
      'gh',
      ['api', `repos/${ghRepo.owner}/${ghRepo.repo}/commits/HEAD`, '--jq', '.sha'],
      repoRoot,
    );
    const remoteSha = remoteHead.stdout.trim();
    if (remoteHead.code === 0 && COMMIT_HEX.test(remoteSha)) {
      const localCount = await countCommitsLocallyBehind(repoRoot, headSha, remoteSha);
      if (localCount !== null) return localCount;
    }
    return countStrictlyBehindLocalTrackingRef(repoRoot, headSha);
  }

  // 2. Non-GitHub `https://` URLs ONLY: isolated non-repo `ls-remote` (never reads repo `.git/config`).
  if (isSafeNonGitHubHttpsRemoteUrl(remoteUrl)) {
    const lsRemote = await runIsolatedHttpsLsRemote(remoteUrl);
    if (lsRemote.code === 0) {
      let remoteSha: string | null = null;
      for (const line of lsRemote.stdout.split('\n')) {
        const match = /^([0-9a-f]{40}(?:[0-9a-f]{24})?)\tHEAD$/u.exec(line.trim());
        if (match !== null) {
          remoteSha = match[1]!;
          break;
        }
      }
      if (remoteSha !== null) {
        const localCount = await countCommitsLocallyBehind(repoRoot, headSha, remoteSha);
        if (localCount !== null) return localCount;
      }
    }
    return countStrictlyBehindLocalTrackingRef(repoRoot, headSha);
  }

  // 3. Local paths, `file://`, `ssh://`, `ext::`, rejected GitHub URLs, etc.: never invoke `git ls-remote`;
  // fall back to pure local `origin/HEAD` only when it proves behind > 0.
  return countStrictlyBehindLocalTrackingRef(repoRoot, headSha);
}

function checkExistingOutputDir(
  outReal: string,
  canonicalProjectPath: string,
): { readonly error: LaunchResult | null; readonly existingCaptureId?: string } {
  const here = probe(outReal);
  if (typeof here === 'object') {
    return {
      error: { ok: false, exitCode: 2, code: 'invalid-out-path', message: `Output path cannot be inspected: ${here.unreadable}` },
    };
  }
  if (here === 'absent') return { error: null };
  if (here !== 'directory') {
    return {
      error: { ok: false, exitCode: 2, code: 'invalid-out-path', message: `Output path ${outReal} exists and is not a directory` },
    };
  }

  // Reject any pre-planted symlinks on launch-owned subdirectories or files before reading or writing.
  for (const rel of ['data', 'assets', 'data/capture.json', 'assets/style.css', 'assets/shell.html'] as const) {
    const entryProbe = probe(path.join(outReal, rel));
    if (typeof entryProbe === 'object') {
      return {
        error: { ok: false, exitCode: 2, code: 'invalid-out-path', message: `Output child ${rel} cannot be inspected: ${entryProbe.unreadable}` },
      };
    }
    if (entryProbe === 'symlink') {
      return {
        error: { ok: false, exitCode: 2, code: 'invalid-out-path', message: `Output path ${rel} under ${outReal} is a symbolic link; refusing symlinked site output` },
      };
    }
  }

  let entries: string[];
  try {
    entries = fs.readdirSync(outReal);
  } catch (cause) {
    return {
      error: {
        ok: false,
        exitCode: 2,
        code: 'invalid-out-path',
        message: `Output directory ${outReal} cannot be listed (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})`,
      },
    };
  }
  if (entries.length === 0) return { error: null };

  const captureFile = path.join(outReal, 'data', 'capture.json');
  const captureRaw = readBoundedJsonFile(captureFile, undefined, outReal);
  if (!captureRaw.ok) {
    return {
      error: {
        ok: false,
        exitCode: 2,
        code: 'out-not-compatible',
        message: `Output directory ${outReal} is non-empty and has no readable data/capture.json for this project (${captureRaw.error})`,
      },
    };
  }
  const validated = validateCaptureRecord(captureRaw.data);
  if (!validated.ok) {
    return {
      error: {
        ok: false,
        exitCode: 2,
        code: 'out-not-compatible',
        message: `Output directory ${outReal} holds an invalid data/capture.json: ${validated.errors.join('; ')}`,
      },
    };
  }
  const existingIntent = resolvePathIntent(path.resolve(validated.value.project.path));
  const existingReal = existingIntent.resolved ? existingIntent.realPath : validated.value.project.path;
  if (existingReal !== canonicalProjectPath) {
    return {
      error: {
        ok: false,
        exitCode: 2,
        code: 'out-not-compatible',
        message: `Output directory ${outReal} holds a Syzygy site for a different project (${existingReal})`,
      },
    };
  }
  return { error: null, existingCaptureId: validated.value.captureId };
}

function computeNextCaptureId(params: {
  readonly existingCaptureId: string | undefined;
  readonly canonicalProjectPath: string;
  readonly kind: 'git' | 'folder';
  readonly revision: string | null;
  readonly capturedAt: string;
  readonly uncommitted: number | null;
}): string {
  const prevCaptureId = params.existingCaptureId ?? '';
  let nextGen = 1;
  if (params.existingCaptureId !== undefined) {
    const genMatch = /^gen-(\d+)-/u.exec(params.existingCaptureId);
    const prevGen = genMatch !== null ? Number.parseInt(genMatch[1]!, 10) : 1;
    nextGen = Number.isSafeInteger(prevGen) && prevGen >= 1 ? prevGen + 1 : 2;
  }
  const hash12 = sha256(
    `${prevCaptureId}\0${nextGen}\0${params.canonicalProjectPath}\0${params.kind}\0${params.revision ?? 'folder'}\0${params.capturedAt}\0${params.uncommitted ?? 'null'}`,
  ).slice(0, 12);
  return `gen-${nextGen}-${hash12}`;
}

/** Pin a project (Git repository or explicit plain folder) and materialize `capture.json` and `assets/`. */
export async function launchSite(options: LaunchOptions): Promise<LaunchResult> {
  // Reject secret-bearing CLI metadata and input paths before any path resolution or filesystem write (SEC-5).
  if (options.tool !== undefined && hasSecretInRecord(options.tool)) {
    return {
      ok: false,
      exitCode: 2,
      code: 'invalid-metadata',
      message: 'Refused --tool value: matched SEC-5 secret screening.',
    };
  }
  if (options.provider !== undefined && hasSecretInRecord(options.provider)) {
    return {
      ok: false,
      exitCode: 2,
      code: 'invalid-metadata',
      message: 'Refused --provider value: matched SEC-5 secret screening.',
    };
  }
  if (hasSecretInRecord(options.project)) {
    return {
      ok: false,
      exitCode: 2,
      code: 'invalid-metadata',
      message: 'Refused project path: matched SEC-5 secret screening.',
    };
  }
  if (hasSecretInRecord(options.out)) {
    return {
      ok: false,
      exitCode: 2,
      code: 'invalid-out-path',
      message: 'Refused output path: matched SEC-5 secret screening.',
    };
  }

  const projectIntent = resolvePathIntent(path.resolve(options.project));
  if (!projectIntent.resolved) {
    return {
      ok: false,
      exitCode: 2,
      code: 'invalid-project-path',
      message: `Project path cannot be resolved (${projectIntent.reason}): ${projectIntent.detail}`,
    };
  }
  const projectReal = projectIntent.realPath;
  if (hasSecretInRecord(projectReal)) {
    return {
      ok: false,
      exitCode: 2,
      code: 'invalid-metadata',
      message: 'Refused project path: matched SEC-5 secret screening.',
    };
  }
  const projectProbe = probe(projectReal);
  if (typeof projectProbe === 'object') {
    return { ok: false, exitCode: 2, code: 'invalid-project-path', message: `Project path unreadable: ${projectProbe.unreadable}` };
  }
  if (projectProbe !== 'directory') {
    return { ok: false, exitCode: 2, code: 'invalid-project-path', message: `Project path ${projectReal} is not an existing directory` };
  }

  const initialOutAuth = authorizeSiteWriteRoot(options.out, projectReal);
  if (!initialOutAuth.ok) {
    return {
      ok: false,
      exitCode: 2,
      code: initialOutAuth.code,
      message: initialOutAuth.error,
    };
  }
  const outReal = initialOutAuth.outReal;
  if (hasSecretInRecord(outReal)) {
    return {
      ok: false,
      exitCode: 2,
      code: 'invalid-out-path',
      message: 'Refused output path: matched SEC-5 secret screening.',
    };
  }

  // Detect Git repository (never falling through to plain-folder mode if an enclosing Git boundary was found or unreadable).
  const projectEnclosing = findEnclosingGitRepo(projectReal);
  if (typeof projectEnclosing === 'object') {
    return {
      ok: false,
      exitCode: 2,
      code: 'git-error',
      message: `Project Git boundary cannot be inspected: ${projectEnclosing.unreadable}`,
    };
  }

  let kind: 'git' | 'folder';
  let canonicalProjectPath = projectReal;
  let revision: string | null = null;
  let uncommitted: number | null = null;
  let behindRemote: number | 'unknown' | null = null;
  let existingCaptureId: string | undefined;

  if (projectEnclosing !== undefined) {
    const bareRes = await runGit(projectReal, ['rev-parse', '--is-bare-repository']);
    if (bareRes.code === 0 && bareRes.stdout.trim() === 'true') {
      return {
        ok: false,
        exitCode: 2,
        code: 'git-error',
        message: `Project ${projectReal} is a bare Git repository without a working tree; launch requires a checked-out working tree`,
      };
    }
    const topRes = await runGit(projectReal, ['rev-parse', '--show-toplevel']);
    if (topRes.code !== 0 || topRes.stdout.trim().length === 0) {
      const detail = screenDiagnostic(topRes.stderr, 'git rev-parse --show-toplevel failed');
      return {
        ok: false,
        exitCode: 2,
        code: 'git-error',
        message: `Git repository detected at ${projectEnclosing}, but git rev-parse --show-toplevel failed: ${detail}`,
      };
    }

    kind = 'git';
    const topIntent = resolvePathIntent(path.resolve(topRes.stdout.trim()));
    if (!topIntent.resolved) {
      return {
        ok: false,
        exitCode: 2,
        code: 'git-error',
        message: `Git repository root cannot be resolved (${topIntent.reason}): ${topIntent.detail}`,
      };
    }
    canonicalProjectPath = topIntent.realPath;
    if (hasSecretInRecord(canonicalProjectPath)) {
      return {
        ok: false,
        exitCode: 2,
        code: 'invalid-metadata',
        message: 'Refused project path: matched SEC-5 secret screening.',
      };
    }
    const canonicalOutAuth = authorizeSiteWriteRoot(outReal, canonicalProjectPath);
    if (!canonicalOutAuth.ok) {
      return {
        ok: false,
        exitCode: 2,
        code: canonicalOutAuth.code,
        message: canonicalOutAuth.error,
      };
    }
    const existingCheck = checkExistingOutputDir(outReal, canonicalProjectPath);
    if (existingCheck.error !== null) return existingCheck.error;
    existingCaptureId = existingCheck.existingCaptureId;

    const headRes = await runGit(canonicalProjectPath, ['rev-parse', '--verify', 'HEAD^{commit}']);
    const headSha = headRes.stdout.trim();
    if (headRes.code !== 0 || !COMMIT_HEX.test(headSha)) {
      const detail = headRes.stderr ? `: ${screenDiagnostic(headRes.stderr, 'HEAD could not be resolved')}` : '';
      return {
        ok: false,
        exitCode: 2,
        code: 'git-error',
        message: `Git repository ${canonicalProjectPath} has no resolvable HEAD commit${detail}`,
      };
    }
    revision = headSha;

    const uncommittedRes = await countUncommittedFiles(canonicalProjectPath, headSha);
    if (!uncommittedRes.ok) {
      return {
        ok: false,
        exitCode: 2,
        code: 'git-error',
        message: `Could not inspect working tree status: ${uncommittedRes.error}`,
      };
    }
    uncommitted = uncommittedRes.count;

    behindRemote = await computeBehindRemote(canonicalProjectPath, headSha, Boolean(options.noRemote));
    if (typeof behindRemote === 'number' && behindRemote > 0 && !options.allowBehind) {
      const noun = behindRemote === 1 ? 'commit' : 'commits';
      return {
        ok: false,
        exitCode: 2,
        code: 'behind-remote',
        behindRemote,
        message: `Pinned HEAD is ${behindRemote} ${noun} behind the remote default branch. Ask the user whether to update the checkout or rerun with --allow-behind.`,
      };
    }
  } else {
    kind = 'folder';
    const existingCheck = checkExistingOutputDir(outReal, canonicalProjectPath);
    if (existingCheck.error !== null) return existingCheck.error;
    existingCaptureId = existingCheck.existingCaptureId;
    if (!options.allowFolder) {
      return {
        ok: false,
        exitCode: 2,
        code: 'folder-requires-consent',
        message: `Project ${canonicalProjectPath} is a plain folder without Git version control. Ask the user before reading it unscreened, then rerun with --allow-folder.`,
      };
    }
  }

  const screenedProjectName = screenPublishedText(
    path.basename(canonicalProjectPath),
    'project-withheld',
  ).text;

  const capturedAt = (options.now ?? (() => new Date().toISOString()))();
  const captureId = computeNextCaptureId({
    existingCaptureId,
    canonicalProjectPath,
    kind,
    revision,
    capturedAt,
    uncommitted,
  });

  const rawCapture: CaptureRecord = {
    contract: SITE_CONTRACT_VERSION,
    project: {
      name: screenedProjectName,
      path: canonicalProjectPath,
      kind,
    },
    revision,
    uncommitted,
    behindRemote,
    capturedAt,
    captureId,
    madeBy: {
      tool: options.tool?.trim() || 'syzygy',
      provider: options.provider?.trim() || 'unknown',
    },
  };
  const capture = screenCaptureMetadata(rawCapture).capture;

  try {
    writeSiteJsonAtomic(outReal, 'data/capture.json', capture);
    writeSiteFileAtomic(outReal, 'assets/style.css', SITE_STYLE_CSS);
    writeSiteFileAtomic(outReal, 'assets/shell.html', renderShellTemplate(capture));
  } catch (error) {
    return {
      ok: false,
      exitCode: 2,
      code: 'invalid-out-path',
      message: error instanceof Error ? error.message : String(error),
    };
  }

  return {
    ok: true,
    capture,
    outDir: outReal,
    filesWritten: ['data/capture.json', 'assets/style.css', 'assets/shell.html'],
  };
}
