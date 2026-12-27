import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildCanonicalObserverManifests,
  buildObserverImportIndex,
  classifyPrFileResourceKind,
  countLines,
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
  normalizeGitRepoPath,
  parseUnifiedDiffHunks,
  resolveGoImports,
  resolvePythonImports,
  resolveRustImports,
  resolveTsImports,
  safeBoundaryEcho,
  screenTextFailClosed,
  SEC5_WITHHELD_PLACEHOLDER,
  type CanonicalManifestSourceEntry,
  type ObserverImportIndex,
  type PrCoverageArtifactInput,
  type PrFileChangeInput,
  type PrFileChangeStatus,
  type PullRequestInput,
  type ResourceKind,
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
const UTF8_FATAL_DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function splitBufferByNul(buf: Buffer): Buffer[] {
  const out: Buffer[] = [];
  let start = 0;
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] === 0) {
      out.push(buf.subarray(start, i));
      start = i + 1;
    }
  }
  if (start < buf.length) out.push(buf.subarray(start));
  return out;
}

function decodeStrictGitPath(slice: Buffer | undefined): string | null {
  if (!slice || slice.length === 0) return null;
  try {
    return normalizeGitRepoPath(UTF8_FATAL_DECODER.decode(slice));
  } catch {
    return null;
  }
}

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

function buildPrImportIndex(
  repoPath: string,
  headSha: string,
  knownHeadPaths: ReadonlySet<string>,
): ObserverImportIndex {
  const allPaths = [...knownHeadPaths];
  // Do NOT arbitrarily truncate workspace manifests at 256 (`Codex R2-2 P2`).
  const manifestPaths = allPaths.filter((p) => MANIFEST_PATH_RE.test(p));
  const manifestBlobs = readBlobsAtRev(repoPath, headSha, manifestPaths).texts;

  const manifestEntries: CanonicalManifestSourceEntry[] = [];
  for (const [mPath, text] of manifestBlobs.entries()) {
    if (mPath === 'Cargo.toml' || mPath.endsWith('/Cargo.toml')) {
      const dir = mPath.includes('/') ? mPath.slice(0, mPath.lastIndexOf('/')) : '';
      const srcDir = dir ? `${dir}/src` : 'src';
      if (knownHeadPaths.has(`${srcDir}/lib.rs`) || knownHeadPaths.has(`${srcDir}/main.rs`)) {
        manifestEntries.push({ path: mPath, cargoRaw: text });
      }
    } else if (mPath === 'go.mod' || mPath.endsWith('/go.mod')) {
      manifestEntries.push({ path: mPath, goModRaw: text });
    } else if (mPath === 'package.json' || mPath.endsWith('/package.json')) {
      manifestEntries.push({ path: mPath, pkgRaw: text });
    } else if (/(?:^|\/)tsconfig(?:\.[^/]+)?\.json$/u.test(mPath)) {
      manifestEntries.push({ path: mPath, tsConfigRaw: text });
    }
  }
  const manifests = buildCanonicalObserverManifests(manifestEntries, '');
  return buildObserverImportIndex(allPaths, manifests);
}

function extractImportsFromSource(
  filePath: string,
  text: string,
  index: ObserverImportIndex,
): { readonly imports: readonly string[]; readonly parseFailed: boolean } {
  const lang = languageForObservedPath(filePath);
  try {
    if (lang === 'typescript' || lang === 'javascript') {
      return {
        imports: resolveTsImports(filePath, extractTsImportSpecifiers(text, { allowJsx: /\.[jt]sx$/iu.test(filePath) }), index),
        parseFailed: false,
      };
    }
    if (lang === 'rust') {
      return { imports: resolveRustImports(filePath, extractRustImportSpecs(text), index), parseFailed: false };
    }
    if (lang === 'python') {
      return { imports: resolvePythonImports(filePath, extractPythonImportSpecs(text), index), parseFailed: false };
    }
    if (lang === 'go') {
      return { imports: resolveGoImports(filePath, extractGoImportPaths(text), index), parseFailed: false };
    }
  } catch {
    return { imports: [], parseFailed: true };
  }
  return { imports: [], parseFailed: false };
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

/**
 * Screens per-file excerpts extracted by `@syzygy/orrery-core`'s single canonical
 * `parseUnifiedDiffHunks` parser (`Claude R2-1` diff-parser consolidation).
 * Distinguishes genuine secret/unclassifiable content (excludes whole file) from an ordinary
 * source line mentioning a filename like `.env` (withholds excerpt only).
 */
function screenParsedPatchExcerpts(
  rawExcerptsByPath: Readonly<Record<string, string>>,
  screenedHeadPaths: ReadonlySet<string>,
  secretPaths: Set<string>,
): Map<string, string> {
  const excerpts = new Map<string, string>();
  for (const [p, rawBlock] of Object.entries(rawExcerptsByPath)) {
    if (!screenedHeadPaths.has(p) || secretPaths.has(p) || isSecretExcludedPath(p) || !screenTextFailClosed(p).ok) {
      continue;
    }
    const rawLines = rawBlock.split('\n');
    const safeLines: string[] = [];
    let tainted = false;
    let secretFile = false;
    for (const line of rawLines) {
      if (detectUnclassifiableContent(line).unclassifiable || hasSecretContent(line)) {
        secretFile = true;
        break;
      }
      if (matchesSecretPathText(line)) {
        tainted = true;
        break;
      }
      if (safeLines.length < 24) safeLines.push(line.slice(0, 200));
    }
    if (secretFile) {
      secretPaths.add(p);
      continue;
    }
    if (tainted || safeLines.length === 0) continue;
    const joined = safeLines.join('\n');
    if (detectUnclassifiableContent(joined).unclassifiable || hasSecretContent(joined)) {
      secretPaths.add(p);
      continue;
    }
    const screened = screenTextFailClosed(joined);
    if (screened.ok) {
      excerpts.set(p, screened.text);
    }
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

  // Extract head commit metadata for default title/author when caller omitted them.
  // Track every SEC-5 metadata withholding explicitly (`agy R2-1 E-7`) so `sec5WithheldTextCount` is never silently zeroed!
  let sec5WithheldTextCount = 0;
  const screenMetaField = (raw: string): string => {
    const res = screenTextFailClosed(raw);
    if (res.ok) return res.text;
    sec5WithheldTextCount += 1;
    return SEC5_WITHHELD_PLACEHOLDER;
  };

  let rawHeadSubject = `${headCheck.ref} → ${baseCheck.ref}`;
  let rawHeadAuthor = 'unknown';
  let headDate: string | undefined;
  try {
    const metaOut = gitText(repoPath, ['log', '-1', '--no-show-signature', '--format=%s%x1f%an%x1f%aI', headSha]).trim();
    const [subj, auth, iso] = metaOut.split('\x1f');
    if (subj) rawHeadSubject = subj;
    if (auth) rawHeadAuthor = auth;
    if (iso) headDate = iso;
  } catch {
    // Keep fallback metadata
  }

  // 1. Name-status with NUL delimiters (`-z`) and rename detection (`-M`), decoding raw pathname slices strictly as UTF-8 (`Codex R2-2 E6`, `Codex E10`)
  const nameStatusBuf = gitBuf(repoPath, ['diff', '--no-color', '--name-status', '-z', '-M', mergeBaseSha, headSha]);
  const nsTokenBufs = splitBufferByNul(nameStatusBuf);
  interface StatusRec {
    status: PrFileChangeStatus;
    path: string;
    previousPath?: string;
  }
  const statusMap = new Map<string, StatusRec>();
  let invalidUtf8DiffPathCount = 0;
  for (let i = 0; i < nsTokenBufs.length; ) {
    const code = nsTokenBufs[i]?.toString('utf8') ?? '';
    if (!code) {
      i += 1;
      continue;
    }
    const letter = code[0];
    if (letter === 'R' || letter === 'C') {
      const normPrev = decodeStrictGitPath(nsTokenBufs[i + 1]);
      const normNext = decodeStrictGitPath(nsTokenBufs[i + 2]);
      i += 3;
      if (normNext) {
        statusMap.set(normNext, {
          status: letter === 'R' ? 'renamed' : 'added',
          path: normNext,
          ...(normPrev ? { previousPath: normPrev } : {}),
        });
      } else {
        invalidUtf8DiffPathCount += 1;
      }
    } else {
      const normP = decodeStrictGitPath(nsTokenBufs[i + 1]);
      i += 2;
      if (!normP) {
        invalidUtf8DiffPathCount += 1;
        continue;
      }
      const status: PrFileChangeStatus =
        letter === 'A' ? 'added' : letter === 'D' ? 'deleted' : 'modified';
      statusMap.set(normP, { status, path: normP });
    }
  }

  // 2. Numstat with `-U0`, `--no-ext-diff`, `--no-textconv`, and NUL delimiters (`-z`) so line addition counts
  // match the `-U0` unified diff without triggering `diff.external` (`Claude R5 #2`, `Codex R2-2 E6`, `Codex E10`)!
  const numstatBuf = gitBuf(repoPath, [
    'diff',
    '--no-color',
    '-U0',
    '--no-ext-diff',
    '--no-textconv',
    '--numstat',
    '-z',
    '-M',
    mergeBaseSha,
    headSha,
  ]);
  const numTokenBufs = splitBufferByNul(numstatBuf);
  const numstatMap = new Map<string, { additions: number; deletions: number }>();
  for (let i = 0; i < numTokenBufs.length; ) {
    const tokBuf = numTokenBufs[i];
    if (!tokBuf || tokBuf.length === 0) {
      i += 1;
      continue;
    }
    const firstTab = tokBuf.indexOf(0x09);
    const secondTab = firstTab >= 0 ? tokBuf.indexOf(0x09, firstTab + 1) : -1;
    if (firstTab >= 0 && secondTab >= 0) {
      const addStr = tokBuf.subarray(0, firstTab).toString('utf8');
      const delStr = tokBuf.subarray(firstTab + 1, secondTab).toString('utf8');
      const add = addStr === '-' ? 0 : Number.parseInt(addStr, 10) || 0;
      const del = delStr === '-' ? 0 : Number.parseInt(delStr, 10) || 0;
      const pathSlice = tokBuf.subarray(secondTab + 1);
      if (pathSlice.length === 0) {
        // Rename format under -z: "<add>\t<del>\t\0<old>\0<new>\0"
        const normNext = decodeStrictGitPath(numTokenBufs[i + 2]);
        i += 3;
        if (normNext) numstatMap.set(normNext, { additions: add, deletions: del });
      } else {
        const normP = decodeStrictGitPath(pathSlice);
        i += 1;
        if (normP) numstatMap.set(normP, { additions: add, deletions: del });
      }
    } else {
      i += 1;
    }
  }

  // 3. Zero-context unified diff parsed ONCE via core's canonical `parseUnifiedDiffHunks` (`Claude R2-1`, `Codex E7/E10`)
  const unifiedDiff = gitText(repoPath, [
    '-c',
    'core.quotepath=false',
    '-c',
    'color.ui=never',
    '-c',
    'color.diff=never',
    '-c',
    'diff.noprefix=false',
    '-c',
    'diff.mnemonicPrefix=false',
    'diff',
    '--no-color',
    '-U0',
    '--no-ext-diff',
    '--no-textconv',
    '-M',
    mergeBaseSha,
    headSha,
  ]);
  const parsedHunks = parseUnifiedDiffHunks(unifiedDiff, { captureExcerpts: true, maxExcerptChars: 6_000 });
  const addedLinesByPath = parsedHunks.addedLinesByPath;

  // 4. Read head tree file list (strict UTF-8 path preservation)
  const knownHeadPaths = new Set<string>();
  try {
    const treeBuf = gitBuf(repoPath, ['ls-tree', '-r', '-z', '--name-only', headSha]);
    for (const pSlice of splitBufferByNul(treeBuf)) {
      const norm = decodeStrictGitPath(pSlice);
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
  const patchExcerpts = screenParsedPatchExcerpts(parsedHunks.excerptsByPath, screenedHeadPaths, secretPaths);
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
  let unscreenedExcludedCount = invalidUtf8DiffPathCount;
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
    let rustTestRanges: readonly { readonly startLine: number; readonly endLine: number }[] = [];
    let parseFailed = false;
    if (text !== undefined && languageForObservedPath(p) === 'rust') {
      try {
        rustTestRanges = findRustInlineTestRanges(text);
      } catch {
        parseFailed = true;
      }
    }
    const hasInlineTests = rustTestRanges.length > 0;
    const inlineTestsChanged =
      hasInlineTests &&
      addedLines.length > 0 &&
      addedLines.some((ln) => rustTestRanges.some((r) => ln >= r.startLine && ln <= r.endLine));

    let imports: readonly string[] = [];
    if (text && (resourceKind === 'test' || resourceKind === 'code')) {
      const impRes = extractImportsFromSource(p, text, importIndex);
      imports = impRes.imports;
      if (impRes.parseFailed) parseFailed = true;
    }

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
      ...(parseFailed ? { parseFailed: true } : {}),
      ...(excerpt ? { patchExcerpt: excerpt } : {}),
    });
  }

  const safeTitle = screenMetaField(opts.title?.trim() || rawHeadSubject);
  const safeAuthor = screenMetaField(opts.author?.trim() || rawHeadAuthor);
  const safeBaseRef = screenMetaField(baseCheck.ref);
  const safeHeadRef = screenMetaField(headCheck.ref);
  const safeForgeProvider = opts.forgeProvider ? screenMetaField(opts.forgeProvider) : undefined;
  let safeExternalUrl: string | undefined;
  if (opts.externalUrl) {
    const urlRes = screenTextFailClosed(opts.externalUrl);
    if (urlRes.ok) {
      safeExternalUrl = urlRes.text;
    } else {
      sec5WithheldTextCount += 1;
    }
  }

  return {
    metadata: {
      ...(opts.number !== undefined ? { number: opts.number } : {}),
      title: safeTitle,
      author: safeAuthor,
      baseRef: safeBaseRef,
      headRef: safeHeadRef,
      baseSha,
      headSha,
      mergeBaseSha,
      ...(safeExternalUrl ? { externalUrl: safeExternalUrl } : {}),
      ...(safeForgeProvider ? { forgeProvider: safeForgeProvider } : {}),
      state: opts.state ?? 'open',
      ...(headDate ? { updatedAt: headDate } : {}),
    },
    files,
    ...(sec5ExcludedPathCount > 0 ? { sec5ExcludedPathCount } : {}),
    ...(sec5WithheldTextCount > 0 ? { sec5WithheldTextCount } : {}),
    ...(unscreenedExcludedCount > 0 ? { unscreenedExcludedCount } : {}),
    ...(opts.coverage ? { coverage: opts.coverage } : {}),
  };
}
