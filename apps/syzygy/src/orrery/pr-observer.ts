import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildObserverImportIndex,
  classifyPrFileResourceKind,
  detectUnclassifiableContent,
  extractGoImportPaths,
  extractPythonImportSpecs,
  extractRustImportSpecs,
  extractTsImportSpecifiers,
  findRustInlineTestRanges,
  hasSecretContent,
  ISOLATED_GIT_CONFIG_ARGS,
  ISOLATED_GIT_ENV_OVERRIDES,
  isSecretExcludedPath,
  languageForObservedPath,
  matchesSecretPathText,
  normalizeRepoPath,
  parseGoModModulePath,
  parsePackageJsonDecl,
  parseTsConfigAliases,
  parseUnifiedDiffAddedLines,
  resolveGoImports,
  resolvePythonImports,
  resolveRustImports,
  resolveTsImports,
  safeBoundaryEcho,
  screenTextFailClosed,
  unquoteGitPath,
  type GoModuleDecl,
  type ObserverImportIndex,
  type PrCoverageArtifactInput,
  type PrFileChangeInput,
  type PrFileChangeStatus,
  type PullRequestInput,
  type ResourceKind,
  type TsPathAlias,
  type WorkspacePackageDecl,
} from '@syzygy/orrery-core';

/**
 * Read-only, zero-execution Git Pull Request observer (`REQ-orrery-map-surface-019`, `SEC-3`, `SEC-4`, `SEC-5`).
 *
 * Uses shared hardened isolated Git flags (`ISOLATED_GIT_CONFIG_ARGS` + `ISOLATED_GIT_ENV_OVERRIDES`)
 * so observed repository code/hooks/gpg/diff helpers/tests NEVER execute and the target repository is
 * NEVER mutated.
 */

const SANITIZED_ENV: NodeJS.ProcessEnv = {
  PATH: process.env['PATH'] || '/usr/bin:/bin',
  ...ISOLATED_GIT_ENV_OVERRIDES,
};

const MAX_BLOB_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BLOB_BYTES = 32 * 1024 * 1024;
const MANIFEST_PATH_RE = /(?:^|\/)(?:Cargo\.toml|go\.mod|package\.json|tsconfig(?:\.[^/]+)?\.json)$/u;

function safeDirectoryArgs(repoPath: string): string[] {
  const trimmed = repoPath.trim();
  if (!trimmed || trimmed === '*') return [];
  const lexical = resolve(trimmed);
  const dirs = new Set<string>([lexical]);
  try {
    dirs.add(realpathSync(lexical));
  } catch {
    // Keep lexical path when repo cannot be resolved.
  }
  const out: string[] = [];
  for (const dir of dirs) {
    if (dir && dir !== '*') out.push('-c', `safe.directory=${dir}`);
  }
  return out;
}

function gitBuf(repoPath: string, args: readonly string[], input?: string): Buffer {
  return execFileSync('git', [...ISOLATED_GIT_CONFIG_ARGS, ...safeDirectoryArgs(repoPath), '-C', repoPath, ...args], {
    env: SANITIZED_ENV,
    input,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

function gitText(repoPath: string, args: readonly string[]): string {
  return gitBuf(repoPath, args).toString('utf8');
}

/**
 * Fail-closed Git ref validation: rejects leading dashes (option injection),
 * control chars, whitespace, `..` traversal, and shell metacharacters.
 */
export function validateGitRefName(raw: string): { readonly ok: true; readonly ref: string } | { readonly ok: false; readonly error: string } {
  const ref = raw.trim();
  if (!ref || ref.length > 200) {
    return { ok: false, error: 'Git ref must be a non-empty string (<= 200 chars).' };
  }
  if (ref.startsWith('-') || ref.startsWith('/') || ref.endsWith('/') || ref.endsWith('.')) {
    return { ok: false, error: `Invalid Git ref "${ref}": leading dash or boundary slash/dot is forbidden.` };
  }
  if (ref.includes('..') || ref.includes('@{') || /[\s~^:?*[\]\\;|$`"'<>]/u.test(ref)) {
    return { ok: false, error: `Invalid Git ref "${ref}": disallowed characters or range syntax.` };
  }
  if (!/^[A-Za-z0-9._/@+-]+$/u.test(ref)) {
    return { ok: false, error: `Invalid Git ref "${ref}": contains unsupported characters.` };
  }
  return { ok: true, ref };
}

export interface GitRefInfo {
  readonly name: string;
  readonly fullRef: string;
  readonly kind: 'branch' | 'remote' | 'pr' | 'tag';
  readonly sha: string;
}

/**
 * Lists local branches, remote branches, and fetched `refs/pull/<n>/head` refs read-only
 * so the Orrery UI can present a live branch/PR selector.
 */
export function listGitRefsForPr(repoPath: string): readonly GitRefInfo[] {
  if (!repoPath || !existsSync(repoPath)) return [];
  try {
    const out = gitText(repoPath, [
      'for-each-ref',
      '--sort=-committerdate',
      '--format=%(refname)%09%(objectname:short)',
      'refs/heads',
      'refs/remotes',
      'refs/pull',
    ]);
    const refs: GitRefInfo[] = [];
    for (const line of out.split(/\r?\n/u)) {
      if (!line.trim()) continue;
      const [fullRef, sha] = line.split('\t');
      if (!fullRef || !sha) continue;
      if (fullRef.endsWith('/HEAD')) continue;
      if (!screenTextFailClosed(fullRef).ok) continue;
      if (fullRef.startsWith('refs/heads/')) {
        refs.push({ name: fullRef.slice('refs/heads/'.length), fullRef, kind: 'branch', sha });
      } else if (fullRef.startsWith('refs/remotes/')) {
        refs.push({ name: fullRef.slice('refs/remotes/'.length), fullRef, kind: 'remote', sha });
      } else if (fullRef.startsWith('refs/pull/')) {
        refs.push({ name: fullRef.slice('refs/'.length), fullRef, kind: 'pr', sha });
      }
      if (refs.length >= 80) break;
    }
    return refs;
  } catch {
    return [];
  }
}

export interface ObserveGitPrOptions {
  readonly baseRef: string;
  readonly headRef: string;
  readonly number?: number;
  readonly title?: string;
  readonly author?: string;
  readonly externalUrl?: string;
  readonly forgeProvider?: string;
  readonly state?: 'open' | 'merged' | 'closed' | 'draft';
  readonly coverage?: PrCoverageArtifactInput;
}

function countLines(text: string): number {
  if (!text) return 0;
  const lines = text.split(/\r?\n/u);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines.length;
}

function parseCargoTomlCrateName(text: string): string | null {
  const pkgIdx = text.search(/^\s*\[package\]\s*$/mu);
  if (pkgIdx === -1) return null;
  const slice = text.slice(pkgIdx, pkgIdx + 1200);
  const m = /^\s*name\s*=\s*"([A-Za-z0-9_-]+)"/mu.exec(slice);
  return m?.[1] ? m[1].replaceAll('-', '_') : null;
}

function buildPrImportIndex(
  repoPath: string,
  headSha: string,
  knownHeadPaths: ReadonlySet<string>,
): ObserverImportIndex {
  const allPaths = [...knownHeadPaths];
  const manifestPaths = allPaths.filter((p) => MANIFEST_PATH_RE.test(p)).slice(0, 256);
  const manifestBlobs = readBlobsAtRev(repoPath, headSha, manifestPaths).texts;

  const rustCrates = new Map<string, string>();
  const workspacePackages: WorkspacePackageDecl[] = [];
  const tsPathAliases: TsPathAlias[] = [];
  const goModules: GoModuleDecl[] = [];

  for (const [mPath, text] of manifestBlobs.entries()) {
    const dir = mPath.includes('/') ? mPath.slice(0, mPath.lastIndexOf('/')) : '';
    if (mPath === 'Cargo.toml' || mPath.endsWith('/Cargo.toml')) {
      const crateName = parseCargoTomlCrateName(text);
      if (crateName) {
        const srcDir = dir ? `${dir}/src` : 'src';
        const libPath = `${srcDir}/lib.rs`;
        const mainPath = `${srcDir}/main.rs`;
        if (knownHeadPaths.has(libPath) || knownHeadPaths.has(mainPath)) {
          rustCrates.set(crateName, srcDir);
          const dirSlug = (dir.split('/').pop() || '').replaceAll('-', '_');
          if (dirSlug && !rustCrates.has(dirSlug)) rustCrates.set(dirSlug, srcDir);
        }
      }
    } else if (mPath === 'go.mod' || mPath.endsWith('/go.mod')) {
      const modPath = parseGoModModulePath(text);
      if (modPath) goModules.push({ modulePath: modPath, rootDir: dir });
    } else if (mPath === 'package.json' || mPath.endsWith('/package.json')) {
      const decl = parsePackageJsonDecl(mPath, text);
      if (decl) workspacePackages.push(decl);
    } else if (/(?:^|\/)tsconfig(?:\.[^/]+)?\.json$/u.test(mPath)) {
      tsPathAliases.push(...parseTsConfigAliases(mPath, text));
    }
  }

  return buildObserverImportIndex(allPaths, {
    rustCrates,
    workspacePackages,
    tsPathAliases,
    goModules,
  });
}

function extractImportsFromSource(filePath: string, text: string, index: ObserverImportIndex): readonly string[] {
  const lang = languageForObservedPath(filePath);
  if (lang === 'typescript' || lang === 'javascript') {
    return resolveTsImports(filePath, extractTsImportSpecifiers(text), index);
  }
  if (lang === 'rust') {
    return resolveRustImports(filePath, extractRustImportSpecs(text), index);
  }
  if (lang === 'python') {
    return resolvePythonImports(filePath, extractPythonImportSpecs(text), index);
  }
  if (lang === 'go') {
    return resolveGoImports(filePath, extractGoImportPaths(text), index);
  }
  return [];
}

function readBlobsAtRev(
  repoPath: string,
  rev: string,
  paths: readonly string[],
): {
  readonly texts: Map<string, string>;
  readonly secretPaths: Set<string>;
  readonly unscreenedPaths: Set<string>;
} {
  const texts = new Map<string, string>();
  const secretPaths = new Set<string>();
  const unscreenedPaths = new Set<string>();
  if (paths.length === 0) return { texts, secretPaths, unscreenedPaths };

  // First check blob sizes with NUL-delimited `--batch-check -Z` so non-ASCII/special pathnames are lossless (`Codex E7`)
  // and huge generated/binary blobs never blow our memory budget.
  const specs = paths.map((p) => `${rev}:${p}`).join('\0') + '\0';
  let checkOut: string;
  try {
    checkOut = gitBuf(repoPath, ['cat-file', '--batch-check', '-Z'], specs).toString('utf8');
  } catch {
    for (const p of paths) unscreenedPaths.add(p);
    return { texts, secretPaths, unscreenedPaths };
  }
  const readablePaths: string[] = [];
  let budgetedBytes = 0;
  const checkLines = checkOut.split('\0');
  for (let i = 0; i < paths.length; i += 1) {
    const p = paths[i]!;
    const header = checkLines[i] ?? '';
    const parts = header.split(' ');
    if (parts.length < 3 || parts[1] !== 'blob') {
      unscreenedPaths.add(p);
      continue;
    }
    const size = Number.parseInt(parts[2]!, 10);
    if (!Number.isFinite(size) || size < 0 || size > MAX_BLOB_BYTES) {
      unscreenedPaths.add(p);
      continue;
    }
    if (budgetedBytes + size > MAX_TOTAL_BLOB_BYTES) {
      unscreenedPaths.add(p);
      continue;
    }
    budgetedBytes += size;
    readablePaths.push(p);
  }
  if (readablePaths.length === 0) return { texts, secretPaths, unscreenedPaths };

  const input = readablePaths.map((p) => `${rev}:${p}`).join('\0') + '\0';
  let buf: Buffer;
  try {
    buf = gitBuf(repoPath, ['cat-file', '--batch', '-Z'], input);
  } catch {
    for (const p of readablePaths) unscreenedPaths.add(p);
    return { texts, secretPaths, unscreenedPaths };
  }
  let offset = 0;
  for (let i = 0; i < readablePaths.length; i += 1) {
    const p = readablePaths[i]!;
    const nul = buf.indexOf(0x00, offset);
    if (nul === -1) {
      for (let j = i; j < readablePaths.length; j += 1) unscreenedPaths.add(readablePaths[j]!);
      break;
    }
    const header = buf.subarray(offset, nul).toString('utf8');
    offset = nul + 1;
    const parts = header.split(' ');
    if (parts[1] === 'missing' || parts.length < 3) {
      unscreenedPaths.add(p);
      continue;
    }
    const size = Number.parseInt(parts[2]!, 10);
    if (!Number.isFinite(size) || size < 0) {
      for (let j = i; j < readablePaths.length; j += 1) unscreenedPaths.add(readablePaths[j]!);
      break;
    }
    const body = buf.subarray(offset, offset + size);
    offset += size + 1;
    if (body.includes(0)) {
      unscreenedPaths.add(p);
      continue;
    }
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(body);
      if (detectUnclassifiableContent(text).unclassifiable || hasSecretContent(text)) {
        secretPaths.add(p);
        continue;
      }
      texts.set(p, text);
    } catch {
      // Non-UTF8 binary fails closed as unclassifiable/unscreened
      unscreenedPaths.add(p);
    }
  }
  return { texts, secretPaths, unscreenedPaths };
}

function extractPatchExcerpts(
  diffText: string,
  screenedHeadPaths: ReadonlySet<string>,
  secretPaths: Set<string>,
): Map<string, string> {
  const byPath = new Map<string, string[]>();
  let cur: string | null = null;
  let curTainted = false;
  let hunkOldLeft = 0;
  let hunkNewLeft = 0;
  for (const line of diffText.split(/\r?\n/u)) {
    const inHunk = hunkOldLeft > 0 || hunkNewLeft > 0;
    if (inHunk) {
      if (line.startsWith('\\ ')) continue;
      if (line.startsWith('+')) {
        hunkNewLeft = Math.max(0, hunkNewLeft - 1);
      } else if (line.startsWith('-')) {
        hunkOldLeft = Math.max(0, hunkOldLeft - 1);
      } else if (line.startsWith(' ')) {
        hunkOldLeft = Math.max(0, hunkOldLeft - 1);
        hunkNewLeft = Math.max(0, hunkNewLeft - 1);
      } else {
        hunkOldLeft = 0;
        hunkNewLeft = 0;
      }
    }
    if (!inHunk) {
      if (line.startsWith('diff --git ')) {
        cur = null;
        curTainted = false;
        continue;
      }
      if (line.startsWith('+++ ')) {
        const raw = line.slice(4).trim();
        if (raw === '/dev/null') {
          cur = null;
          curTainted = false;
          continue;
        }
        const unquoted = unquoteGitPath(raw);
        const cleaned = normalizeRepoPath(unquoted.replace(/^b\//u, ''));
        // SEC-5 fail-closed (Claude Blocker 2 / Codex E5): NEVER attach a patch excerpt unless
        // the whole head blob was read and passed whole-blob SEC-5 screening!
        if (
          cleaned &&
          screenedHeadPaths.has(cleaned) &&
          !isSecretExcludedPath(cleaned) &&
          !secretPaths.has(cleaned) &&
          screenTextFailClosed(cleaned).ok
        ) {
          cur = cleaned;
          curTainted = false;
          if (!byPath.has(cleaned)) byPath.set(cleaned, []);
        } else {
          cur = null;
          curTainted = true;
        }
        continue;
      }
      if (line.startsWith('--- ')) continue;
      if (line.startsWith('@@ ')) {
        const m = /^@@\s+-(\d+)(?:,(\d+))?\s+\+(\d+)(?:,(\d+))?\s+@@/u.exec(line);
        if (m) {
          const oldCount = m[2] !== undefined ? Number.parseInt(m[2], 10) : 1;
          const newCount = m[4] !== undefined ? Number.parseInt(m[4], 10) : 1;
          hunkOldLeft = Number.isInteger(oldCount) && oldCount > 0 ? oldCount : 0;
          hunkNewLeft = Number.isInteger(newCount) && newCount > 0 ? newCount : 0;
        }
      }
    }
    if (!cur || curTainted) continue;
    if (line.startsWith('@@ ') || line.startsWith('+') || line.startsWith('-')) {
      if (!inHunk && line.startsWith('--- ')) continue;
      // SEC-5: screen the FULL diff line BEFORE truncating to 200 chars!
      // Distinguish genuine secret/unclassifiable content (excludes file from PR) from an ordinary
      // source line merely mentioning a filename like `.env` (withholds excerpt only; Claude Blocker 1!).
      if (detectUnclassifiableContent(line).unclassifiable || hasSecretContent(line)) {
        secretPaths.add(cur);
        byPath.delete(cur);
        curTainted = true;
        continue;
      }
      if (matchesSecretPathText(line)) {
        byPath.delete(cur);
        curTainted = true;
        continue;
      }
      const arr = byPath.get(cur);
      if (arr && arr.length < 24) arr.push(line.slice(0, 200));
    }
  }
  const excerpts = new Map<string, string>();
  for (const [p, lines] of byPath.entries()) {
    if (secretPaths.has(p) || !screenedHeadPaths.has(p)) continue;
    const joined = lines.join('\n');
    if (detectUnclassifiableContent(joined).unclassifiable || hasSecretContent(joined)) {
      secretPaths.add(p);
      continue;
    }
    const screened = screenTextFailClosed(joined);
    if (screened.ok) {
      excerpts.set(p, screened.text);
    }
    // If only matchesSecretPathText triggered on the joined excerpt, withhold excerpt without dropping ordinary file!
  }
  return excerpts;
}

/**
 * Observes a pull request strictly read-only from local Git refs using `git merge-base <base> <head>..<head>`.
 * Returns a `PullRequestInput` ready for `@syzygy/orrery-core`'s `compilePullRequestDiff`.
 */
export function observeGitPullRequest(repoPath: string, opts: ObserveGitPrOptions): PullRequestInput {
  if (!repoPath || !existsSync(repoPath)) {
    throw new Error(`Target Git repository not found: ${repoPath}`);
  }
  const baseCheck = validateGitRefName(opts.baseRef);
  if (!baseCheck.ok) throw new Error(baseCheck.error);
  const headCheck = validateGitRefName(opts.headRef);
  if (!headCheck.ok) throw new Error(headCheck.error);

  const baseSha = gitText(repoPath, ['rev-parse', '--verify', `${baseCheck.ref}^{commit}`]).trim();
  const headSha = gitText(repoPath, ['rev-parse', '--verify', `${headCheck.ref}^{commit}`]).trim();
  let mergeBaseSha: string;
  try {
    mergeBaseSha = gitText(repoPath, ['merge-base', baseSha, headSha]).trim();
    if (!mergeBaseSha) throw new Error('empty merge-base');
  } catch {
    throw new Error(
      `Cannot observe pull request diff: baseRef "${safeBoundaryEcho(baseCheck.ref)}" and headRef "${safeBoundaryEcho(headCheck.ref)}" share no common merge-base (disjoint histories).`,
    );
  }

  // Extract head commit metadata for default title/author when caller omitted them
  let headSubject = `${headCheck.ref} → ${baseCheck.ref}`;
  let headAuthor = 'unknown';
  let headDate: string | undefined;
  try {
    const metaOut = gitText(repoPath, ['log', '-1', '--no-show-signature', '--format=%s%x1f%an%x1f%aI', headSha]).trim();
    const [subj, auth, iso] = metaOut.split('\x1f');
    if (subj) headSubject = safeBoundaryEcho(subj);
    if (auth) headAuthor = safeBoundaryEcho(auth);
    if (iso) headDate = iso;
  } catch {
    // Keep fallback metadata
  }

  // 1. Name-status with NUL delimiters (`-z`) and rename detection (`-M`)
  const nameStatusRaw = gitBuf(repoPath, ['diff', '--name-status', '-z', '-M', mergeBaseSha, headSha]).toString('utf8');
  const nsTokens = nameStatusRaw.split('\0');
  interface StatusRec {
    status: PrFileChangeStatus;
    path: string;
    previousPath?: string;
  }
  const statusMap = new Map<string, StatusRec>();
  for (let i = 0; i < nsTokens.length; ) {
    const code = nsTokens[i];
    if (!code) {
      i += 1;
      continue;
    }
    const letter = code[0];
    if (letter === 'R' || letter === 'C') {
      const prev = nsTokens[i + 1] ?? '';
      const next = nsTokens[i + 2] ?? '';
      i += 3;
      const normNext = normalizeRepoPath(next);
      const normPrev = normalizeRepoPath(prev);
      if (normNext) {
        statusMap.set(normNext, {
          status: letter === 'R' ? 'renamed' : 'added',
          path: normNext,
          ...(normPrev ? { previousPath: normPrev } : {}),
        });
      }
    } else {
      const p = nsTokens[i + 1] ?? '';
      i += 2;
      const normP = normalizeRepoPath(p);
      if (!normP) continue;
      const status: PrFileChangeStatus =
        letter === 'A' ? 'added' : letter === 'D' ? 'deleted' : 'modified';
      statusMap.set(normP, { status, path: normP });
    }
  }

  // 2. Numstat with NUL delimiters (`-z`) for exact additions/deletions
  const numstatRaw = gitBuf(repoPath, ['diff', '--numstat', '-z', '-M', mergeBaseSha, headSha]).toString('utf8');
  const numTokens = numstatRaw.split('\0');
  const numstatMap = new Map<string, { additions: number; deletions: number }>();
  for (let i = 0; i < numTokens.length; ) {
    const tok = numTokens[i];
    if (!tok) {
      i += 1;
      continue;
    }
    const parts = tok.split('\t');
    if (parts.length >= 3) {
      const add = parts[0] === '-' ? 0 : Number.parseInt(parts[0]!, 10) || 0;
      const del = parts[1] === '-' ? 0 : Number.parseInt(parts[1]!, 10) || 0;
      if (parts[2] === '') {
        // Rename format under -z: "<add>\t<del>\t\0<old>\0<new>\0"
        const next = numTokens[i + 2] ?? '';
        i += 3;
        const normNext = normalizeRepoPath(next);
        if (normNext) numstatMap.set(normNext, { additions: add, deletions: del });
      } else {
        const normP = normalizeRepoPath(parts[2]!);
        i += 1;
        if (normP) numstatMap.set(normP, { additions: add, deletions: del });
      }
    } else {
      i += 1;
    }
  }

  // 3. Zero-context unified diff for exact added line numbers + screened excerpts (core.quotepath=false + unquoteGitPath; `Codex E7`)
  const unifiedDiff = gitText(repoPath, ['-c', 'core.quotepath=false', 'diff', '-U0', '--no-ext-diff', '--no-textconv', '-M', mergeBaseSha, headSha]);
  const addedLinesByPath = parseUnifiedDiffAddedLines(unifiedDiff);

  // 4. Read head tree file list (for resolving relative & manifest-backed imports accurately)
  const knownHeadPaths = new Set<string>();
  try {
    const treeBuf = gitBuf(repoPath, ['ls-tree', '-r', '-z', '--name-only', headSha]).toString('utf8');
    for (const p of treeBuf.split('\0')) {
      const norm = normalizeRepoPath(p);
      if (norm && !isSecretExcludedPath(norm) && screenTextFailClosed(norm).ok) knownHeadPaths.add(norm);
    }
  } catch {
    // Fallback to diff paths only
  }

  // Read head blobs for non-deleted non-secret diff files AND base blobs for deleted diff files (SEC-5 / Codex E5)
  const pathsToRead: string[] = [];
  const deletedPathsToScreen: string[] = [];
  for (const [p, rec] of statusMap.entries()) {
    if (isSecretExcludedPath(p) || (rec.previousPath ? isSecretExcludedPath(rec.previousPath) : false)) continue;
    if (!screenTextFailClosed(p).ok) continue;
    if (rec.status === 'deleted') {
      deletedPathsToScreen.push(p);
      continue;
    }
    pathsToRead.push(p);
  }
  const { texts: blobTexts, secretPaths, unscreenedPaths } = readBlobsAtRev(repoPath, headSha, pathsToRead);
  // Screen deleted files at mergeBaseSha fail-closed so deleting a secret-bearing or unclassifiable blob is excluded!
  if (deletedPathsToScreen.length > 0) {
    const delRes = readBlobsAtRev(repoPath, mergeBaseSha, deletedPathsToScreen);
    for (const sp of delRes.secretPaths) secretPaths.add(sp);
    for (const up of delRes.unscreenedPaths) unscreenedPaths.add(up);
  }
  // Fail-closed under RFC5-16 / Claude ASR-R3 A7: any blob that could not be whole-blob screened (non-UTF8 binary/image,
  // oversize >2 MiB, budget overflow, or cat-file error) is excluded from PR records and excerpts, while counted in
  // `unscreenedExcludedCount` separately from genuine secret-path/secret-content exclusions (`sec5ExcludedPathCount`).
  const excludedUnscreened = new Set(unscreenedPaths);
  const screenedHeadPaths = new Set(blobTexts.keys());
  const patchExcerpts = extractPatchExcerpts(unifiedDiff, screenedHeadPaths, secretPaths);
  for (const sp of secretPaths) {
    knownHeadPaths.delete(sp);
  }
  for (const up of excludedUnscreened) {
    knownHeadPaths.delete(up);
  }
  const importIndex = buildPrImportIndex(repoPath, headSha, knownHeadPaths);

  // 5. Assemble PrFileChangeInput list (SEC-5 fail-closed: omit secret-path, secret-content, and unscreened blobs before leaving observer!)
  const files: PrFileChangeInput[] = [];
  let sec5ExcludedPathCount = 0;
  let unscreenedExcludedCount = 0;
  for (const [p, rec] of [...statusMap.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    if (
      isSecretExcludedPath(p) ||
      !screenTextFailClosed(p).ok ||
      (rec.previousPath !== undefined && (isSecretExcludedPath(rec.previousPath) || !screenTextFailClosed(rec.previousPath).ok)) ||
      secretPaths.has(p)
    ) {
      sec5ExcludedPathCount += 1;
      continue;
    }
    if (excludedUnscreened.has(p)) {
      unscreenedExcludedCount += 1;
      continue;
    }
    const ns = numstatMap.get(p) ?? { additions: 0, deletions: 0 };
    // Shared canonical PR role classifier (`agy R5 E-2 / S-1`, `Codex R5 E4`): keeps `openspec/specs/*/spec.md`
    // as `'spec'` and `docs/specs/*.md` as `'doc'` instead of misclassifying specs as test files!
    const resourceKind: ResourceKind = classifyPrFileResourceKind(p);
    const text = blobTexts.get(p);
    const addedLines = addedLinesByPath[p] ?? [];
    const excerpt = patchExcerpts.get(p);

    // Parse Rust inline test ranges ONCE per file (`Codex R5 S6`) so `hasInlineTests` and `inlineTestsChanged`
    // share one pass and production edits outside bounded `#[test]` items NEVER get test credit (`Codex E2`).
    const rustTestRanges =
      text !== undefined && languageForObservedPath(p) === 'rust' ? findRustInlineTestRanges(text) : [];
    const hasInlineTests = rustTestRanges.length > 0;
    const inlineTestsChanged =
      hasInlineTests &&
      addedLines.length > 0 &&
      addedLines.some((ln) => rustTestRanges.some((r) => ln >= r.startLine && ln <= r.endLine));

    const imports = text && (resourceKind === 'test' || resourceKind === 'code')
      ? extractImportsFromSource(p, text, importIndex)
      : [];

    files.push({
      path: p,
      ...(rec.previousPath ? { previousPath: rec.previousPath } : {}),
      status: rec.status,
      additions: ns.additions,
      deletions: ns.deletions,
      ...(addedLines.length > 0 ? { addedLines } : {}),
      ...(text !== undefined ? { lineCount: countLines(text) } : {}),
      resourceKind,
      language: languageForObservedPath(p),
      ...(imports.length > 0 ? { imports } : {}),
      ...(hasInlineTests ? { hasInlineTests: true } : {}),
      ...(inlineTestsChanged ? { inlineTestsChanged: true } : {}),
      ...(excerpt ? { patchExcerpt: excerpt } : {}),
    });
  }

  return {
    metadata: {
      ...(opts.number !== undefined ? { number: opts.number } : {}),
      title: safeBoundaryEcho(opts.title?.trim() || headSubject),
      author: safeBoundaryEcho(opts.author?.trim() || headAuthor),
      baseRef: safeBoundaryEcho(baseCheck.ref),
      headRef: safeBoundaryEcho(headCheck.ref),
      baseSha,
      headSha,
      mergeBaseSha,
      ...(opts.externalUrl ? { externalUrl: opts.externalUrl } : {}),
      ...(opts.forgeProvider ? { forgeProvider: safeBoundaryEcho(opts.forgeProvider) } : {}),
      state: opts.state ?? 'open',
      ...(headDate ? { updatedAt: headDate } : {}),
    },
    files,
    ...(sec5ExcludedPathCount > 0 ? { sec5ExcludedPathCount } : {}),
    ...(unscreenedExcludedCount > 0 ? { unscreenedExcludedCount } : {}),
    ...(opts.coverage ? { coverage: opts.coverage } : {}),
  };
}
