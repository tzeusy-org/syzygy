/**
 * Shared Node.js SEC-1 / SEC-3 / SEC-4 path-containment, isolated Git inspection,
 * and URL normalization helpers for Orrery CLI, observers, and benchmarks (`agy S-2`,
 * `Codex E3`, `agy E-5`, `agy M-3`, `Codex W2`).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readlinkSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import {
  ISOLATED_GIT_CONFIG_ARGS,
  ISOLATED_GIT_ENV_OVERRIDES,
  safeBoundaryEcho,
  validateLoopbackOrTailnetUrl,
} from '../../../packages/orrery-core/dist/index.js';

export const SANITIZED_GIT_ENV = {
  PATH: process.env.PATH || '/usr/bin:/bin',
  ...ISOLATED_GIT_ENV_OVERRIDES,
};

/** Accepts both 40-char SHA-1 and 64-char SHA-256 Git commit object IDs (`Codex W2`). */
export const GIT_COMMIT_OID_RE = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;

export function resolveExistingAncestorRealpath(targetPath) {
  let cursor = resolve(targetPath);
  const trail = [];
  for (let depth = 0; depth < 64; depth += 1) {
    let st = null;
    try {
      st = lstatSync(cursor);
    } catch {
      st = null;
    }
    if (st && st.isSymbolicLink()) {
      // Follow dangling/chained symlinks fail-closed using realpathSync(dirname) so relative symlinks
      // inside symlinked parent directories resolve identically to the OS kernel (SEC-4).
      const linkTarget = readlinkSync(cursor);
      cursor = resolve(realpathSync(dirname(cursor)), linkTarget);
      continue;
    }
    if (st) break;
    const parent = dirname(cursor);
    if (parent === cursor) break;
    trail.unshift(relative(parent, cursor));
    cursor = parent;
  }
  const baseReal = existsSync(cursor) ? realpathSync(cursor) : cursor;
  return trail.length > 0 ? resolve(baseReal, ...trail) : baseReal;
}

export function isPathInsideOrEqual(candidatePath, rootPath) {
  const rel = relative(rootPath, candidatePath);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

export function assertConfinedInsideInstanceDir(instanceDir, rawPath, label) {
  const realInstance = resolveExistingAncestorRealpath(instanceDir);
  const candidate = resolve(realInstance, rawPath);
  const resolvedCandidate = resolveExistingAncestorRealpath(candidate);
  if (!isPathInsideOrEqual(resolvedCandidate, realInstance)) {
    throw new Error(
      `SEC-4 fail-closed: manifest ${label} ("${safeBoundaryEcho(String(rawPath))}") escapes instance directory (${realInstance}).`,
    );
  }
  return candidate;
}

/**
 * Checks whether `dirOrFilePath` (or its deepest existing ancestor) sits inside a Git worktree,
 * working reliably on unborn-HEAD repositories AND subdirectories of cross-user repositories (`agy E-5`,
 * `Claude ASR-R3 B2`, `SEC-4`). Fails CLOSED (throws) on unexpected `git` errors rather than silently
 * treating an uncheckable path as outside a worktree.
 */
export function inspectGitWorkTree(targetPath) {
  const resolved = resolveExistingAncestorRealpath(targetPath);
  let probe = resolved;
  while (probe && !existsSync(probe)) {
    const parent = dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  if (!existsSync(probe)) {
    return { insideWorkTree: false, realToplevel: null };
  }
  const st = lstatSync(probe);
  if (!st.isDirectory()) probe = dirname(probe);
  const realProbe = realpathSync(probe);
  let isInside;
  try {
    isInside = execFileSync(
      'git',
      [...ISOLATED_GIT_CONFIG_ARGS, '-c', 'safe.directory=*', '-C', realProbe, 'rev-parse', '--is-inside-work-tree'],
      { env: SANITIZED_GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    ).trim();
  } catch (err) {
    const stderrText = String(err?.stderr ?? '');
    if (err?.status === 128 && /not a git repository/iu.test(stderrText)) {
      return { insideWorkTree: false, realToplevel: null };
    }
    throw new Error(
      `SEC-4 fail-closed: unable to verify git worktree containment for "${safeBoundaryEcho(realProbe)}" (${safeBoundaryEcho(stderrText.trim() || (err instanceof Error ? err.message : String(err)))}).`,
    );
  }
  if (isInside !== 'true') {
    return { insideWorkTree: false, realToplevel: null };
  }
  const showTop = execFileSync(
    'git',
    [...ISOLATED_GIT_CONFIG_ARGS, '-c', 'safe.directory=*', '-C', realProbe, 'rev-parse', '--show-toplevel'],
    { env: SANITIZED_GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ).trim();
  const realToplevel = showTop && existsSync(showTop) ? realpathSync(showTop) : realProbe;
  return { insideWorkTree: true, realToplevel };
}

export function verifyGitRepoHead(repoPath) {
  const absRepo = resolve(repoPath);
  if (!existsSync(absRepo)) {
    return { ok: false, insideWorkTree: false, error: `Target repository path does not exist: ${absRepo}` };
  }
  const realRepo = realpathSync(absRepo);
  const wt = inspectGitWorkTree(realRepo);
  if (!wt.insideWorkTree || !wt.realToplevel) {
    return { ok: false, insideWorkTree: false, error: `Path is not a git work tree: ${realRepo}` };
  }
  const realToplevel = wt.realToplevel;
  try {
    const headFull = execFileSync(
      'git',
      [...ISOLATED_GIT_CONFIG_ARGS, '-c', `safe.directory=${realRepo}`, '-c', `safe.directory=${realToplevel}`, '-C', realRepo, 'rev-parse', '--verify', 'HEAD'],
      { env: SANITIZED_GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    ).trim();
    if (!GIT_COMMIT_OID_RE.test(headFull)) {
      return { ok: false, insideWorkTree: true, realToplevel, error: `Target repository has an unborn or invalid HEAD: ${realRepo}` };
    }
    return { ok: true, insideWorkTree: true, realRepo, realToplevel, headFull };
  } catch (err) {
    return {
      ok: false,
      insideWorkTree: true,
      realToplevel,
      error: `Target repository is unreadable or has an unborn HEAD (${realRepo}): ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * SEC-4 fail-closed guard: refuses any output or instance path that resolves inside
 * the observed target repository root (or inside any Git worktree when `forbidAnyGitWorkTree` is true).
 */
export function assertOutsideGitWorkTree(candidatePath, targetRepoPath, contextLabel, options = {}) {
  const resolvedCandidate = resolveExistingAncestorRealpath(candidatePath);
  if (targetRepoPath) {
    const wtTarget = inspectGitWorkTree(targetRepoPath);
    const repoRoot = wtTarget.realToplevel || resolveExistingAncestorRealpath(targetRepoPath);
    if (isPathInsideOrEqual(resolvedCandidate, repoRoot)) {
      throw new Error(
        `${contextLabel} refused (SEC-4): path (${resolvedCandidate}) resolves inside target git repository (${repoRoot}).`,
      );
    }
  }
  if (options.forbidAnyGitWorkTree) {
    const candWt = inspectGitWorkTree(resolvedCandidate);
    if (candWt.insideWorkTree && candWt.realToplevel) {
      throw new Error(
        `${contextLabel} refused (SEC-4): path (${resolvedCandidate}) resolves inside a git worktree (${candWt.realToplevel}).`,
      );
    }
  }
  return resolvedCandidate;
}

/**
 * Normalizes `--notify-url` consistently across `orrery refresh` and `orrery pr` (`agy M-3`):
 * a bare origin (`http://127.0.0.1:4173` or `.../`) automatically appends `defaultPath`,
 * while a URL that already ends with a specific API path is preserved verbatim.
 */
export function normalizeNotifyUrl(rawUrl, defaultPath, contextLabel = 'orrery') {
  const trimmed = String(rawUrl ?? '').trim();
  const check = validateLoopbackOrTailnetUrl(trimmed, {
    label: '--notify-url',
    allowTailnetCgnatHttp: true,
    forbidQueryAndHash: true,
  });
  if (!check.ok) {
    throw new Error(`${contextLabel} refused (SEC-1): ${check.reason}`);
  }
  const parsed = new URL(check.url);
  const normDefault = defaultPath.startsWith('/') ? defaultPath : `/${defaultPath}`;
  const cleanPath = parsed.pathname.replace(/\/+$/u, '');
  if (cleanPath === '') {
    parsed.pathname = normDefault;
  } else if (cleanPath.endsWith(normDefault) || cleanPath.includes('/api/')) {
    parsed.pathname = cleanPath;
  } else {
    // Support subpath-mounted tailnet URLs (e.g. `https://host.ts.net/orrery` -> `/orrery/api/prs`; `agy M-2`)!
    parsed.pathname = `${cleanPath}${normDefault}`;
  }
  return parsed.toString();
}
