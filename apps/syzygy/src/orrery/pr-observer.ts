import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import {
  classifyObservedFileRole,
  detectUnclassifiableContent,
  hasSecretContent,
  isSecretExcludedPath,
  languageForObservedPath,
  normalizeRepoPath,
  parseUnifiedDiffAddedLines,
  screenTextFailClosed,
  type PrCoverageArtifactInput,
  type PrFileChangeInput,
  type PrFileChangeStatus,
  type PullRequestInput,
  type ResourceKind,
} from '@syzygy/orrery-core';

/**
 * Read-only, zero-execution Git Pull Request observer (`REQ-orrery-map-surface-019`, `SEC-3`, `SEC-4`, `SEC-5`).
 *
 * Uses strictly isolated Git flags (`core.fsmonitor=false`, `core.hooksPath=/dev/null`,
 * `protocol.file.allow=never`, `--no-optional-locks`, `--no-replace-objects`) and sanitized
 * environment variables so observed repository code/hooks/tests NEVER execute and the target
 * repository is NEVER mutated.
 */

const ISOLATED_GIT_ARGS = [
  '-c',
  'core.fsmonitor=false',
  '-c',
  'core.hooksPath=/dev/null',
  '-c',
  'protocol.file.allow=never',
  '--no-optional-locks',
  '--no-replace-objects',
] as const;

const SANITIZED_ENV: NodeJS.ProcessEnv = {
  PATH: process.env['PATH'] || '/usr/bin:/bin',
  HOME: '/nonexistent',
  LANG: 'C.UTF-8',
  LC_ALL: 'C.UTF-8',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_TERMINAL_PROMPT: '0',
};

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
  return execFileSync('git', [...ISOLATED_GIT_ARGS, ...safeDirectoryArgs(repoPath), '-C', repoPath, ...args], {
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

function isTestFilePath(path: string, role: ResourceKind): boolean {
  if (role === 'test') return true;
  return (
    /(?:^|\/)(?:tests?|__tests__|spec|specs|benches)\//iu.test(path) ||
    /\.(?:test|spec)\.[a-z0-9]+$/iu.test(path) ||
    /(?:^|\/)test_[^/]+\.py$/iu.test(path) ||
    /_test\.(?:go|py|rs|ts|js)$/iu.test(path)
  );
}

function countLines(text: string): number {
  if (!text) return 0;
  const lines = text.split(/\r?\n/u);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines.length;
}

function extractImportsFromSource(filePath: string, text: string, knownPaths: ReadonlySet<string>): string[] {
  const resolved = new Set<string>();
  const dir = dirname(filePath).replace(/\\/gu, '/');

  // TypeScript / JavaScript relative imports
  if (/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu.test(filePath)) {
    const re = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\)/gu;
    for (const m of text.matchAll(re)) {
      const spec = m[1] || m[2];
      if (!spec || !spec.startsWith('.')) continue;
      const base = posix.normalize(dir === '.' ? spec : `${dir}/${spec}`);
      const stripped = base.replace(/\.(?:js|mjs|cjs|ts|tsx|jsx)$/u, '');
      const candidates = [
        base,
        `${stripped}.ts`,
        `${stripped}.tsx`,
        `${stripped}.js`,
        `${stripped}.mjs`,
        `${stripped}/index.ts`,
        `${stripped}/index.js`,
      ];
      for (const c of candidates) {
        const norm = normalizeRepoPath(c);
        if (norm && knownPaths.has(norm)) {
          resolved.add(norm);
          break;
        }
      }
    }
  }

  // Rust `use crate_name::module` or `use crate::module`
  if (filePath.endsWith('.rs')) {
    const modMatches = text.matchAll(/\buse\s+(?:crate|[a-zA-Z0-9_]+)::([a-zA-Z0-9_]+)/gu);
    const stems = new Set<string>();
    for (const m of modMatches) {
      if (m[1]) stems.add(m[1]);
    }
    if (stems.size > 0) {
      for (const kp of knownPaths) {
        if (!kp.endsWith('.rs')) continue;
        const base = (kp.split('/').pop() ?? '').replace(/\.rs$/u, '');
        if (stems.has(base)) resolved.add(kp);
      }
    }
  }

  // Python `from pkg.mod import ...` or `import pkg.mod`
  if (filePath.endsWith('.py')) {
    const pyMatches = text.matchAll(/(?:^|\n)\s*(?:from\s+([a-zA-Z0-9_.]+)\s+import|import\s+([a-zA-Z0-9_.]+))/gu);
    for (const m of pyMatches) {
      const mod = (m[1] || m[2] || '').replace(/^\.+/u, '');
      if (!mod) continue;
      const asPath = `${mod.replace(/\./gu, '/')}.py`;
      for (const kp of knownPaths) {
        if (kp === asPath || kp.endsWith(`/${asPath}`)) resolved.add(kp);
      }
    }
  }

  return [...resolved].sort();
}

function readBlobsAtRev(repoPath: string, rev: string, paths: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  if (paths.length === 0) return out;
  const input = paths.map((p) => `${rev}:${p}`).join('\n') + '\n';
  let buf: Buffer;
  try {
    buf = gitBuf(repoPath, ['cat-file', '--batch'], input);
  } catch {
    return out;
  }
  let offset = 0;
  for (const p of paths) {
    const nl = buf.indexOf(0x0a, offset);
    if (nl === -1) break;
    const header = buf.subarray(offset, nl).toString('utf8');
    offset = nl + 1;
    const parts = header.split(' ');
    if (parts[1] === 'missing' || parts.length < 3) continue;
    const size = Number.parseInt(parts[2]!, 10);
    if (!Number.isFinite(size) || size < 0) break;
    const body = buf.subarray(offset, offset + size);
    offset += size + 1;
    if (body.includes(0)) continue;
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(body);
      if (detectUnclassifiableContent(text).unclassifiable || hasSecretContent(text)) {
        continue;
      }
      out.set(p, text);
    } catch {
      // Non-UTF8 binary skipped fail-closed
    }
  }
  return out;
}

function extractPatchExcerpts(diffText: string): Map<string, string> {
  const byPath = new Map<string, string[]>();
  let cur: string | null = null;
  for (const line of diffText.split(/\r?\n/u)) {
    if (line.startsWith('+++ ')) {
      const raw = line.slice(4).trim();
      if (raw === '/dev/null') {
        cur = null;
        continue;
      }
      const unquoted = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
      const cleaned = normalizeRepoPath(unquoted.replace(/^b\//u, ''));
      if (cleaned && !isSecretExcludedPath(cleaned)) {
        cur = cleaned;
        if (!byPath.has(cleaned)) byPath.set(cleaned, []);
      } else {
        cur = null;
      }
      continue;
    }
    if (!cur) continue;
    if (line.startsWith('@@ ') || line.startsWith('+') || line.startsWith('-')) {
      if (line.startsWith('--- ')) continue;
      const arr = byPath.get(cur)!;
      if (arr.length < 24) arr.push(line.slice(0, 200));
    }
  }
  const excerpts = new Map<string, string>();
  for (const [p, lines] of byPath.entries()) {
    const joined = lines.join('\n');
    const screened = screenTextFailClosed(joined);
    if (screened.ok) excerpts.set(p, screened.text);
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
  } catch {
    // Disjoint histories fall back to comparing directly against baseSha
    mergeBaseSha = baseSha;
  }

  // Extract head commit metadata for default title/author when caller omitted them
  let headSubject = `${headCheck.ref} → ${baseCheck.ref}`;
  let headAuthor = 'unknown';
  let headDate: string | undefined;
  try {
    const metaOut = gitText(repoPath, ['log', '-1', '--format=%s%x1f%an%x1f%aI', headSha]).trim();
    const [subj, auth, iso] = metaOut.split('\x1f');
    if (subj) headSubject = subj;
    if (auth) headAuthor = auth;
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

  // 3. Zero-context unified diff for exact added line numbers + screened excerpts
  const unifiedDiff = gitText(repoPath, ['diff', '-U0', '--no-ext-diff', '--no-textconv', '-M', mergeBaseSha, headSha]);
  const addedLinesByPath = parseUnifiedDiffAddedLines(unifiedDiff);
  const patchExcerpts = extractPatchExcerpts(unifiedDiff);

  // 4. Read head tree file list (for resolving relative test imports accurately)
  const knownHeadPaths = new Set<string>();
  try {
    const treeBuf = gitBuf(repoPath, ['ls-tree', '-r', '-z', '--name-only', headSha]).toString('utf8');
    for (const p of treeBuf.split('\0')) {
      const norm = normalizeRepoPath(p);
      if (norm && !isSecretExcludedPath(norm)) knownHeadPaths.add(norm);
    }
  } catch {
    // Fallback to diff paths only
  }

  // Read head blobs for non-deleted non-secret diff files (for LOC, inline tests, and test imports)
  const pathsToRead: string[] = [];
  for (const [p, rec] of statusMap.entries()) {
    if (rec.status === 'deleted') continue;
    if (isSecretExcludedPath(p)) continue;
    pathsToRead.push(p);
  }
  const blobTexts = readBlobsAtRev(repoPath, headSha, pathsToRead);

  // 5. Assemble PrFileChangeInput list (SEC-5 screening happens both here and fail-closed inside compilePullRequestDiff)
  const files: PrFileChangeInput[] = [];
  for (const [p, rec] of [...statusMap.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    const ns = numstatMap.get(p) ?? { additions: 0, deletions: 0 };
    const inferredRole = classifyObservedFileRole(p) ?? 'code';
    const resourceKind: ResourceKind = isTestFilePath(p, inferredRole) ? 'test' : inferredRole;
    const text = blobTexts.get(p);
    const addedLines = addedLinesByPath[p] ?? [];
    const hasInlineTests = text !== undefined && /#\[cfg\(test\)\]/u.test(text);
    const excerpt = patchExcerpts.get(p);

    // Detect if inline #[cfg(test)] lines were added/modified in the PR
    let inlineTestsChanged = false;
    if (text && hasInlineTests && addedLines.length > 0) {
      const cfgIdx = text.indexOf('#[cfg(test)]');
      if (cfgIdx !== -1) {
        const cfgLine = text.slice(0, cfgIdx).split(/\r?\n/u).length;
        inlineTestsChanged = addedLines.some((ln) => ln >= cfgLine);
      }
    }

    const imports = text && (resourceKind === 'test' || resourceKind === 'code')
      ? extractImportsFromSource(p, text, knownHeadPaths)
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
      title: opts.title?.trim() || headSubject,
      author: opts.author?.trim() || headAuthor,
      baseRef: baseCheck.ref,
      headRef: headCheck.ref,
      baseSha,
      headSha,
      mergeBaseSha,
      ...(opts.externalUrl ? { externalUrl: opts.externalUrl } : {}),
      ...(opts.forgeProvider ? { forgeProvider: opts.forgeProvider } : {}),
      state: opts.state ?? 'open',
      ...(headDate ? { updatedAt: headDate } : {}),
    },
    files,
    ...(opts.coverage ? { coverage: opts.coverage } : {}),
  };
}
