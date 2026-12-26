import { createHash } from 'node:crypto';
import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';

/** Root XDG state directory where one-shot Trajectory outputs live. */
export function trajectoryStateRoot(): string {
  const stateHome = process.env['XDG_STATE_HOME']?.trim() || join(homedir(), '.local', 'state');
  return join(stateHome, 'syzygy', 'trajectory');
}

/**
 * Collision-safe XDG default state directory outside the target repository.
 */
export function defaultOutputDir(repoPath: string): string {
  const real = resolveRealPath(repoPath);
  const slug = basename(real).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'repo';
  const hash = createHash('sha256').update(real).digest('hex').slice(0, 8);
  return join(trajectoryStateRoot(), `${slug}-${hash}`);
}

export function resolveRealPath(target: string): string {
  const abs = resolve(target);
  return existsSync(abs) ? realpathSync(abs) : abs;
}

/**
 * SEC-4 guard: refuse writing output inside the target repository (handles dangling symlinks and root).
 */
export function assertOutsideRepo(outDir: string, repoPath: string): void {
  const realRepo = resolveRealPath(repoPath);
  const absOut = resolve(outDir);
  let realOut = absOut;
  let probe = absOut;
  while (true) {
    let present = false;
    let isLink = false;
    try {
      isLink = lstatSync(probe).isSymbolicLink();
      present = true;
    } catch {
      present = false;
    }
    if (present) {
      if (isLink && !existsSync(probe)) {
        // Dangling symlink: resolve its parent and re-check the link name safely.
        const parent = resolve(probe, '..');
        if (parent !== probe && existsSync(parent)) {
          realOut = realpathSync(parent) + absOut.slice(parent.length);
        }
        break;
      }
      if (existsSync(probe)) {
        realOut = realpathSync(probe) + absOut.slice(probe.length);
        break;
      }
    }
    const parent = resolve(probe, '..');
    if (parent === probe) break;
    probe = parent;
  }
  const repoPrefix = realRepo === sep ? sep : realRepo + sep;
  if (realOut === realRepo || realOut.startsWith(repoPrefix)) {
    throw new Error(`Refusing to write output inside target repository (SEC-4): ${outDir} is inside ${repoPath}`);
  }
}

/**
 * Strip credentials/tokens from a remote Git URL before embedding it in HTML or JSON.
 */
export function sanitizeRepoUrl(rawUrl: string): string | undefined {
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  const scpMatch = /^git@([^:]+):([^/].*?)(?:\.git)?$/i.exec(trimmed);
  if (scpMatch) {
    return `https://${scpMatch[1]}/${scpMatch[2]}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    parsed.username = '';
    parsed.password = '';
    parsed.search = '';
    parsed.hash = '';
    const cleanPath = parsed.pathname.replace(/\.git$/i, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return undefined;
  }
}
