import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readlinkSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, resolve, sep } from 'node:path';
import type { TrajectoryProject } from '../core/types.js';
import { createScreener } from './screen.js';
export { sanitizeRepoUrl } from './url.js';

const MAX_SYMLINK_HOPS = 32;

/** Root XDG state directory where one-shot Trajectory outputs live. */
export function trajectoryStateRoot(): string {
  const stateHome = process.env['XDG_STATE_HOME']?.trim() || join(homedir(), '.local', 'state');
  return join(stateHome, 'syzygy', 'trajectory');
}

/**
 * Derive a single stable SHA-256 project identity used across comparison windows,
 * Profile 0.2 issuers, and project-scoped feedback stores (R3-05, R3-10).
 */
export function computeProjectId(opts: {
  repoUrl?: string;
  repoPath?: string;
  name?: string;
  tracker: string;
}): string {
  const seed = opts.repoUrl
    ? `url\0${opts.repoUrl}\0${opts.tracker}`
    : opts.repoPath
      ? `local\0${resolveRealPath(opts.repoPath)}\0${opts.tracker}`
      : `name\0${opts.name ?? 'unknown'}\0${opts.tracker}`;
  return createHash('sha256').update(seed).digest('hex');
}

/**
 * Single authoritative project comparability rule shared by explicit `--since` and automatic prior discovery (R4-08):
 * - Known origins must match exactly (rejects conflicting or one-sided origins even if project.id was tampered).
 * - If both sides carry `project.id`, they must match.
 * - Legacy snapshots lacking `project.id` are comparable ONLY when both carry the same non-empty `repoUrl`
 *   (never guesses comparability by display name alone across remote-less local repos).
 */
export function sameProjectIdentity(
  prior: Pick<TrajectoryProject, 'id' | 'repoUrl' | 'tracker'>,
  current: Pick<TrajectoryProject, 'id' | 'repoUrl' | 'tracker'>,
): boolean {
  if (prior.tracker !== current.tracker) return false;
  if ((prior.repoUrl ?? '') !== (current.repoUrl ?? '')) return false;
  if (prior.id && current.id) {
    return prior.id === current.id;
  }
  return Boolean(prior.repoUrl && current.repoUrl && prior.repoUrl === current.repoUrl);
}

/**
 * Collision-safe XDG default state directory outside the target repository.
 * Screens the directory slug fail-closed (SEC-5) so secret-like folder names are never echoed.
 */
export function defaultOutputDir(repoPath: string): string {
  const real = resolveRealPath(repoPath);
  const screener = createScreener();
  const screened = screener.short(basename(real));
  const rawSlug = typeof screened === 'string' ? screened : 'repo';
  const slug = rawSlug.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'repo';
  const hash = createHash('sha256').update(real).digest('hex').slice(0, 8);
  return join(trajectoryStateRoot(), `${slug}-${hash}`);
}

export function resolveRealPath(target: string): string {
  const abs = resolve(target);
  return existsSync(abs) ? realpathSync(abs) : abs;
}

function isBareGitDir(dir: string): boolean {
  try {
    return (
      lstatSync(join(dir, 'HEAD')).isFile() &&
      lstatSync(join(dir, 'objects')).isDirectory() &&
      lstatSync(join(dir, 'refs')).isDirectory()
    );
  } catch {
    return false;
  }
}

/**
 * Walk ancestors of `target` to locate any enclosing Git repository root
 * (both normal/worktree `.git` entries AND bare Git repository directories).
 */
export function findEnclosingGitRoot(target: string): string | undefined {
  let cur = resolvePathFailClosed(target);
  while (true) {
    try {
      lstatSync(join(cur, '.git'));
      return cur;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code && code !== 'ENOENT' && code !== 'ENOTDIR') {
        throw new Error(`Cannot inspect enclosing repository boundary at ${cur} (${code})`);
      }
    }
    if (isBareGitDir(cur)) {
      return cur;
    }
    const parent = dirname(cur);
    if (parent === cur) return undefined;
    cur = parent;
  }
}

/**
 * Resolve a path (existing, non-existent, or containing chained/dangling symlinks) component-by-component
 * matching POSIX kernel resolution: NEVER calls lexical `path.resolve` before walking symlinks so `..`
 * after any symlink segment is always applied AFTER expanding the symlink (SEC-4).
 */
export function resolvePathFailClosed(target: string): string {
  const anchored = isAbsolute(target) ? target : `${process.cwd()}${sep}${target}`;
  const root = anchored.startsWith(sep) ? sep : anchored.slice(0, anchored.indexOf(sep) + 1);
  const pending = anchored.slice(root.length).split(sep).filter(Boolean).reverse();
  let cur = root;
  let hops = 0;

  while (pending.length > 0) {
    const seg = pending.pop()!;
    if (seg === '.') continue;
    if (seg === '..') {
      cur = dirname(cur);
      continue;
    }
    const next = cur === root ? `${root}${seg}` : join(cur, seg);
    let stat;
    try {
      stat = lstatSync(next);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' || code === 'ENOTDIR') {
        cur = next;
        continue;
      }
      throw new Error(`SEC-4 fail-closed: cannot inspect output path ${next} (${code ?? 'error'})`);
    }
    if (stat.isSymbolicLink()) {
      hops++;
      if (hops > MAX_SYMLINK_HOPS) {
        throw new Error(`SEC-4 fail-closed: symlink loop or depth limit exceeded resolving ${target}`);
      }
      let linkTarget: string;
      try {
        linkTarget = readlinkSync(next);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        throw new Error(`SEC-4 fail-closed: cannot read symlink ${next} (${code ?? 'error'})`);
      }
      if (isAbsolute(linkTarget)) {
        cur = root;
        const linkParts = linkTarget.slice(root.length).split(sep).filter(Boolean).reverse();
        for (const part of linkParts) pending.push(part);
      } else {
        const linkParts = linkTarget.split(sep).filter(Boolean).reverse();
        for (const part of linkParts) pending.push(part);
      }
      continue;
    }
    cur = next;
  }
  return cur;
}

function isInsideRoot(candidate: string, forbiddenRoot: string): boolean {
  const prefix = forbiddenRoot === sep ? sep : forbiddenRoot + sep;
  return candidate === forbiddenRoot || candidate.startsWith(prefix);
}

/**
 * Unified SEC-4 containment guard used across ALL output commands:
 * refuses writing inside ANY enclosing Git checkout (worktree, submodule superproject, bare repo, or sibling checkout)
 * as well as inside an explicit target directory (even if not a Git repo).
 * Returns the single authoritative canonical destination path so callers write ONLY to the exact checked path (R4-03).
 */
export function assertOutsideAnyGitRepo(outPath: string, explicitRepo?: string): string {
  const rawAbs = isAbsolute(outPath) ? outPath : `${process.cwd()}${sep}${outPath}`;
  const resolvedDest = resolvePathFailClosed(outPath);
  const resolvedParent = resolvePathFailClosed(dirname(rawAbs));
  const lexicalDest = resolve(outPath);

  if (explicitRepo) {
    const forbidden = new Set<string>();
    const realRepo = resolvePathFailClosed(explicitRepo);
    forbidden.add(realRepo);
    const repoGit = findEnclosingGitRoot(realRepo);
    if (repoGit) forbidden.add(repoGit);
    for (const root of forbidden) {
      if (isInsideRoot(resolvedDest, root) || isInsideRoot(resolvedParent, root) || isInsideRoot(lexicalDest, root)) {
        throw new Error(`Refusing to write output inside target repository (SEC-4): ${outPath} intersects ${root}`);
      }
    }
  }

  const enclosing =
    findEnclosingGitRoot(resolvedDest) ??
    findEnclosingGitRoot(resolvedParent) ??
    findEnclosingGitRoot(lexicalDest);
  if (enclosing) {
    throw new Error(`Refusing to write output inside Git checkout (SEC-4): ${outPath} intersects ${enclosing}`);
  }
  return resolvedDest;
}

function forbiddenRootsFor(forbiddenRepoPath: string): Set<string> {
  const forbidden = new Set<string>();
  const realRepo = resolvePathFailClosed(forbiddenRepoPath);
  forbidden.add(realRepo);
  const enc = findEnclosingGitRoot(realRepo);
  if (enc) forbidden.add(enc);
  return forbidden;
}

function isPathInsideAny(candidate: string, roots: ReadonlySet<string>): boolean {
  for (const root of roots) {
    if (isInsideRoot(candidate, root)) return true;
  }
  return false;
}

/**
 * Build a sanitized child `PATH` containing ONLY absolute directories outside the observed repository (SEC-3, R4-02).
 */
export function sanitizedTrustedPath(
  forbiddenRepoPath: string,
  pathEnv: string | undefined = process.env['PATH'],
): string {
  const forbidden = forbiddenRootsFor(forbiddenRepoPath);
  const safeDirs: string[] = [];
  for (const rawDir of (pathEnv ?? '').split(delimiter)) {
    const dir = rawDir.trim();
    if (!dir || !isAbsolute(dir)) continue;
    let resolvedDir: string;
    try {
      resolvedDir = resolvePathFailClosed(dir);
    } catch {
      continue;
    }
    if (isPathInsideAny(dir, forbidden) || isPathInsideAny(resolvedDir, forbidden)) continue;
    safeDirs.push(dir);
  }
  return safeDirs.join(delimiter);
}

/**
 * SEC-3 trusted executable resolver: searches ONLY absolute `PATH` directories (ignoring empty/relative entries)
 * and rejects any binary (or symlink target) residing inside the observed repository or its enclosing Git root.
 * Returns the original trusted PATH entry (preserving `argv[0]` for symlink-dispatched launchers like snap/mise, R4).
 */
export function resolveTrustedExecutable(
  name: string,
  forbiddenRepoPath: string,
  pathEnv: string | undefined = process.env['PATH'],
): string {
  if (!name || name.includes(sep) || name.includes('/')) {
    throw new Error(`SEC-3 fail-closed: executable name must be a bare command name (${name})`);
  }
  if (!forbiddenRepoPath || typeof forbiddenRepoPath !== 'string') {
    throw new Error('SEC-3 fail-closed: forbiddenRepoPath is required for executable resolution');
  }
  const forbidden = forbiddenRootsFor(forbiddenRepoPath);

  const dirs = (pathEnv ?? '').split(delimiter);
  for (const rawDir of dirs) {
    const dir = rawDir.trim();
    // Ignore empty or relative PATH components (prevents executing binaries from target cwd).
    if (!dir || !isAbsolute(dir)) continue;
    const candidate = join(dir, name);
    let resolvedDir: string;
    let resolvedTarget: string;
    try {
      resolvedDir = resolvePathFailClosed(dir);
      resolvedTarget = resolvePathFailClosed(candidate);
      const st = statSync(resolvedTarget);
      if (!st.isFile() || (st.mode & 0o111) === 0) continue;
    } catch {
      continue;
    }
    if (
      isPathInsideAny(candidate, forbidden) ||
      isPathInsideAny(resolvedDir, forbidden) ||
      isPathInsideAny(resolvedTarget, forbidden)
    ) {
      continue;
    }
    return candidate;
  }

  const err = new Error(`Executable "${name}" not found on trusted absolute PATH`) as NodeJS.ErrnoException;
  err.code = 'ENOENT';
  throw err;
}
