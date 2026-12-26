import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readlinkSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { createScreener } from './screen.js';

const MAX_SYMLINK_HOPS = 32;

/** Root XDG state directory where one-shot Trajectory outputs live. */
export function trajectoryStateRoot(): string {
  const stateHome = process.env['XDG_STATE_HOME']?.trim() || join(homedir(), '.local', 'state');
  return join(stateHome, 'syzygy', 'trajectory');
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
 * matching POSIX kernel resolution: raw symlink target segments are pushed onto the pending stack so `..`
 * is NEVER collapsed lexically before intervening symlinks are expanded (SEC-4).
 */
export function resolvePathFailClosed(target: string): string {
  const abs = resolve(target);
  const root = abs.startsWith(sep) ? sep : abs.slice(0, abs.indexOf(sep) + 1);
  const pending = abs.slice(root.length).split(sep).filter(Boolean).reverse();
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
 * SEC-4 guard: refuse writing output inside the target repository OR any enclosing Git repository.
 * Checks both the resolved destination (following chained/dangling symlinks) AND the resolved parent directory
 * (preventing atomic temp-file writes inside the target repo via an internal symlink pointing outside).
 */
export function assertOutsideRepo(outPath: string, repoPath: string): void {
  const forbidden = new Set<string>();
  const realRepo = resolvePathFailClosed(repoPath);
  forbidden.add(realRepo);
  const enclosing = findEnclosingGitRoot(realRepo);
  if (enclosing) forbidden.add(enclosing);

  const absOut = resolve(outPath);
  const resolvedDest = resolvePathFailClosed(absOut);
  const resolvedParent = resolvePathFailClosed(dirname(absOut));

  for (const root of forbidden) {
    if (isInsideRoot(resolvedDest, root) || isInsideRoot(resolvedParent, root)) {
      throw new Error(`Refusing to write output inside target repository (SEC-4): ${outPath} intersects ${root}`);
    }
  }
}

/**
 * SEC-4 guard for standalone export commands: refuses writing inside ANY enclosing Git checkout
 * (independent of HEAD movement or unborn branches) as well as any explicit `--repo` boundary.
 */
export function assertOutsideAnyGitRepo(outPath: string, explicitRepo?: string): void {
  if (explicitRepo) {
    assertOutsideRepo(outPath, explicitRepo);
  }
  const absOut = resolve(outPath);
  const resolvedDest = resolvePathFailClosed(absOut);
  const resolvedParent = resolvePathFailClosed(dirname(absOut));
  const enclosing = findEnclosingGitRoot(resolvedDest) ?? findEnclosingGitRoot(resolvedParent);
  if (enclosing) {
    throw new Error(`Refusing to write export inside Git checkout (SEC-4): ${outPath} intersects ${enclosing}`);
  }
}

/**
 * Strip credentials/tokens/queries/fragments/trailing slashes from a remote Git URL before embedding it in HTML or JSON.
 * Supports https://, http://, ssh://[user@]host/path, and SCP git@host:path (all normalized through URL).
 */
export function sanitizeRepoUrl(rawUrl: string): string | undefined {
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  let candidate = trimmed;
  // Normalize SCP syntax `git@host:org/repo(.git)` strictly (hostname characters only, no embedded creds/queries).
  const scpMatch = /^git@([A-Za-z0-9.-]+):([^/].*)$/i.exec(trimmed);
  if (scpMatch) {
    const host = scpMatch[1]!;
    const pathPart = scpMatch[2]!;
    if (pathPart.includes('@') || pathPart.includes('?') || pathPart.includes('#')) return undefined;
    candidate = `https://${host}/${pathPart}`;
  } else if (/^ssh:\/\//i.test(trimmed)) {
    try {
      const sshParsed = new URL(trimmed);
      if (!sshParsed.hostname || !/^[A-Za-z0-9.-]+$/.test(sshParsed.hostname)) return undefined;
      candidate = `https://${sshParsed.hostname}${sshParsed.pathname}`;
    } catch {
      return undefined;
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    if (!parsed.hostname || !/^[A-Za-z0-9.-]+$/.test(parsed.hostname)) return undefined;
    parsed.username = '';
    parsed.password = '';
    parsed.search = '';
    parsed.hash = '';
    const cleanPath = parsed.pathname.replace(/\/+$/, '').replace(/\.git$/i, '').replace(/\/+$/, '');
    if (!cleanPath || cleanPath === '/') return undefined;
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return undefined;
  }
}
