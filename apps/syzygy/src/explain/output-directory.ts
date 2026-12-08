// The start check of the explain command's output directory (PEX-REQ-005, its output-directory limb; `design.md`, "Where an
// explanation is kept"). Before anything is created, the directory is judged on its resolved real path, or on that of its
// nearest existing ancestor: it is inside a repository when that path or any ancestor of it holds an entry named `.git`, file or
// directory, or is itself a git directory. A directory that exists must be empty. One that does not exist yet must have a parent
// that does, so that creating it creates nothing outside it. Read-only: this module lstats, reads links and lists one directory.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resolvePathIntent } from '../path-intent.js';

export type OutputDirectoryVerdict =
  | { readonly accepted: true; readonly realPath: string; readonly exists: boolean }
  | { readonly accepted: false; readonly reason: string };

type Probe = 'absent' | 'directory' | 'file' | 'other' | { readonly unreadable: string };

function probe(target: string): Probe {
  try {
    const stats = fs.lstatSync(target);
    return stats.isDirectory() ? 'directory' : stats.isFile() ? 'file' : 'other';
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code ?? 'unknown-error';
    return code === 'ENOENT' || code === 'ENOTDIR' ? 'absent' : { unreadable: `${target} (${code})` };
  }
}

/** A git directory as git itself recognizes one: a `HEAD` file beside `objects` and `refs` directories, or beside the
 * `commondir` file of a linked worktree's directory. */
function isGitDirectory(directory: string): boolean | { readonly unreadable: string } {
  const head = probe(path.join(directory, 'HEAD'));
  if (typeof head === 'object') return head;
  if (head !== 'file') return false;
  const objects = probe(path.join(directory, 'objects'));
  const refs = probe(path.join(directory, 'refs'));
  const commondir = probe(path.join(directory, 'commondir'));
  for (const item of [objects, refs, commondir]) if (typeof item === 'object') return item;
  return (objects === 'directory' && refs === 'directory') || commondir === 'file';
}

/** The repository whose working tree or git directory holds `real` (its nearest existing ancestor first), if any. */
function enclosingRepository(real: string): string | undefined | { readonly unreadable: string } {
  let current = real;
  for (;;) {
    const here = probe(current);
    if (typeof here === 'object') return here;
    if (here === 'directory') {
      const dotGit = probe(path.join(current, '.git'));
      if (typeof dotGit === 'object') return dotGit;
      if (dotGit !== 'absent') return current;
      const gitDirectory = isGitDirectory(current);
      if (typeof gitDirectory === 'object') return gitDirectory;
      if (gitDirectory) return current;
    }
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

export function judgeOutputDirectory(given: string): OutputDirectoryVerdict {
  const resolution = resolvePathIntent(path.resolve(given));
  if (!resolution.resolved) return { accepted: false, reason: `cannot be resolved (${resolution.reason}): ${resolution.detail}` };
  const real = resolution.realPath;
  const repository = enclosingRepository(real);
  if (typeof repository === 'object') return { accepted: false, reason: `cannot be inspected: ${repository.unreadable}` };
  if (repository !== undefined) {
    return { accepted: false, reason: `resolves to ${real}, inside the repository at ${repository}; choose a directory outside every repository` };
  }
  const here = probe(real);
  if (typeof here === 'object') return { accepted: false, reason: `cannot be inspected: ${here.unreadable}` };
  if (here === 'absent') {
    const parent = probe(path.dirname(real));
    if (parent !== 'directory') return { accepted: false, reason: `does not exist and neither does its parent ${path.dirname(real)}` };
    return { accepted: true, realPath: real, exists: false };
  }
  if (here !== 'directory') return { accepted: false, reason: `resolves to ${real}, which is not a directory` };
  let entries: string[];
  try {
    entries = fs.readdirSync(real);
  } catch (cause) {
    return { accepted: false, reason: `cannot be listed (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})` };
  }
  if (entries.length > 0) return { accepted: false, reason: `resolves to ${real}, which is not empty; a run needs an empty or absent directory` };
  return { accepted: true, realPath: real, exists: true };
}

/** Whether `inner`, a resolved real path, is `outer` or lies under it. */
export const isWithin = (outer: string, inner: string): boolean => inner === outer || inner.startsWith(`${outer}${path.sep}`);
