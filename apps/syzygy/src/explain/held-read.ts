// The run's reads of files under a directory it walks (syzygy-x0j4.22, syzygy-x0j4.32): what a walk saw, the one bounded read,
// and the held walk. Each reader that walks binds what it reads to where it meant it, so a directory or file swapped for a link
// while the walk runs is never listed through, descended or read: a walk holds every directory open where it meant it and
// reaches every name through the held handle, and a read must open the file the walk's `lstat` saw, where it saw it. Linux
// only: where `/proc/self/fd` cannot be read, every walk and every walked read is refused (fail closed).
import type { Stats } from 'node:fs';
import { constants } from 'node:fs';
import { lstat, open, readdir, readlink, realpath, type FileHandle } from 'node:fs/promises';
import * as path from 'node:path';

/** Which file a walk saw: its device and inode as the walk's `lstat` saw them, and `real`, where it must be: the real path of
 * the walk's anchor (a directory the observed process cannot replace, its links resolved once, before the walk) joined with
 * the walk's path under it, so a path with no link in it. */
export interface SeenFile {
  readonly dev: number;
  readonly ino: number;
  readonly real: string;
}

/** The real path of `directory`, every link on the way resolved: the anchor a walk joins its relative paths to. */
export const realDirectory = (directory: string): Promise<string> => realpath(directory);

/** The code of the error a walk throws when its root is not where the walk meant it: a link, not a directory, or another path. */
export const ELSEWHERE = 'ELSEWHERE';
export const elsewhere = (root: string): NodeJS.ErrnoException =>
  Object.assign(new Error(`${root} is not a directory where the walk meant it`), { code: ELSEWHERE });

/** A directory a walk holds open, and the real path the kernel gave for it when it was opened. */
export interface HeldDirectory {
  readonly handle: FileHandle;
  readonly real: string;
}

/** Opens `at` as a directory and holds it, only when the kernel's path for what was opened is `real`: `absent` when nothing is
 * there, `elsewhere` when what is there is not a directory, or is reached by a link anywhere on the way (its path is then
 * another). The open follows a link, so the path is the one check; a held directory cannot be swapped from under the walk, since
 * every name in it is then reached through the handle (`inside`) and never through its path again (syzygy-x0j4.32). */
export async function holdDirectory(at: string, real: string): Promise<HeldDirectory | 'absent' | 'elsewhere'> {
  let handle;
  try {
    handle = await open(at, constants.O_RDONLY | constants.O_DIRECTORY);
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return 'absent';
    if (code === 'ENOTDIR' || code === 'ELOOP') return 'elsewhere';
    throw cause;
  }
  if ((await openedAt(handle.fd)) === real) return { handle, real };
  await handle.close();
  return 'elsewhere';
}

/** The path of `name` in a held directory, through its handle: whatever has since been put at the directory's own path, this
 * reaches the directory the walk holds. Linux only, as `openedAt` is. */
export const inside = (directory: HeldDirectory, name: string): string => `/proc/self/fd/${directory.handle.fd}/${name}`;

/** One entry of a held walk: a regular file, a directory the walk holds and is about to walk, or anything else (a link, a
 * device, a FIFO, or a directory that was no longer where the walk saw it when it went to hold it), each with its path under the
 * root, what the walk's `lstat` saw, its path through the held parent (`at`) and what a read of it must find (`seen`); or a name
 * the walk could not see: one gone, or otherwise refused, before its `lstat`, or a held directory whose names cannot be
 * listed. */
export type HeldEntry =
  | { readonly kind: 'file' | 'directory' | 'other'; readonly path: string; readonly stats: Stats; readonly at: string; readonly seen: SeenFile }
  | { readonly kind: 'unseen'; readonly path: string; readonly cause: unknown };

/** Walks the tree under `root`, whose real path must be `real`, in name order, holding every directory open where the walk meant
 * it (`holdDirectory`): each name is listed and `lstat`'d through its held parent, so a directory swapped for a link after the
 * walk saw it is never listed or descended, and the root's own path is checked once, on its open handle (syzygy-x0j4.32). A
 * `visit` that answers true stops the walk. Answers `walked`, `stopped`, or why the root was not walked. A root whose names
 * cannot be listed throws. */
export async function walkHeld(
  root: string,
  real: string,
  visit: (entry: HeldEntry) => boolean | void | Promise<boolean | void>,
): Promise<'walked' | 'stopped' | 'absent' | 'elsewhere'> {
  const top = await holdDirectory(root, real);
  if (typeof top === 'string') return top;
  const walk = async (directory: HeldDirectory, relative: string): Promise<boolean> => {
    let names: string[];
    try {
      names = (await readdir(`/proc/self/fd/${directory.handle.fd}`)).sort();
    } catch (cause) {
      if (relative === '') throw cause;
      return (await visit({ kind: 'unseen', path: relative, cause })) === true;
    }
    for (const name of names) {
      const entry = relative === '' ? name : `${relative}/${name}`;
      const at = inside(directory, name);
      let stats;
      try {
        stats = await lstat(at);
      } catch (cause) {
        if ((await visit({ kind: 'unseen', path: entry, cause })) === true) return true;
        continue;
      }
      const seen: SeenFile = { dev: stats.dev, ino: stats.ino, real: path.join(directory.real, name) };
      if (stats.isDirectory()) {
        let held;
        try {
          held = await holdDirectory(at, seen.real);
        } catch (cause) {
          // A directory the walk may not open (its permissions): its names cannot be listed.
          if ((await visit({ kind: 'unseen', path: entry, cause })) === true) return true;
          continue;
        }
        if (typeof held === 'string') {
          if ((await visit({ kind: 'other', path: entry, stats, at, seen })) === true) return true;
          continue;
        }
        try {
          if ((await visit({ kind: 'directory', path: entry, stats, at, seen })) === true) return true;
          if (await walk(held, entry)) return true;
        } finally {
          await held.handle.close();
        }
      } else if ((await visit({ kind: stats.isFile() ? 'file' : 'other', path: entry, stats, at, seen })) === true) {
        return true;
      }
    }
    return false;
  };
  try {
    return (await walk(top, '')) ? 'stopped' : 'walked';
  } finally {
    await top.handle.close();
  }
}

/** The bytes of the regular file `relative` (`/` between segments) under `root`, whose real path must be `real`, read up to
 * `most` through directories held where the path means them, the file the one its parent's `lstat` saw, where it saw it:
 * `elsewhere` when the root, or a directory on the way, is not a directory there. */
export async function readHeld(root: string, real: string, relative: string, most: number): Promise<Uint8Array | 'over' | 'not-a-file' | 'elsewhere'> {
  const segments = relative.split('/');
  const last = segments.pop();
  if (last === undefined || last === '' || segments.some((segment) => segment === '' || segment === '.' || segment === '..') || last === '.' || last === '..') return 'not-a-file';
  let directory = await holdDirectory(root, real);
  if (typeof directory === 'string') return 'elsewhere';
  try {
    for (const segment of segments) {
      const next: HeldDirectory | 'absent' | 'elsewhere' = await holdDirectory(inside(directory, segment), path.join(directory.real, segment));
      if (typeof next === 'string') return 'elsewhere';
      await directory.handle.close();
      directory = next;
    }
    const at = inside(directory, last);
    let stats;
    try {
      stats = await lstat(at);
    } catch {
      return 'not-a-file';
    }
    if (!stats.isFile()) return 'not-a-file';
    return await readBounded(at, most, { dev: stats.dev, ino: stats.ino, real: path.join(directory.real, last) });
  } finally {
    await directory.handle.close();
  }
}

/** Where an open file is, as the kernel names it now: `/proc/self/fd/<fd>` reads as the path the file was reached by, every
 * link on the way resolved. Linux only; where it cannot be read, nothing, and the file is refused. */
async function openedAt(fd: number): Promise<string | undefined> {
  return readlink(`/proc/self/fd/${fd}`).catch(() => undefined);
}

/** A file's bytes, read only up to `most`, and only when the path names a regular file when it is opened: `over` when it holds
 * more (it may have grown since it was measured), `not-a-file` when it is a link or anything else, or not the file `seen`. The
 * open neither follows a link in the last component (`O_NOFOLLOW`; a regular file seen by `lstat` may be swapped for a link
 * before the open) nor waits on a FIFO (`O_NONBLOCK`), and what was opened is checked by `fstat`.
 *
 * `O_NOFOLLOW` does not reach a directory on the way: one a walk saw may be swapped for a link to another before the open, or
 * before the walk's own `lstat` of the file, and both follow it. So a caller that walked to the file passes `seen`, and the
 * file opened must be the one the walk's `lstat` saw, by device and inode (the #1215 review's S2), and must sit where the walk
 * meant: the kernel's path for the open file must be `seen.real` (the #1226 review's S2, a swap before the child's `lstat`,
 * where the `lstat` and the open both saw the outside file). The path is checked on the file already open, so no swap at any
 * moment before it, of any directory between the anchor and the file, passes it (syzygy-x0j4.22). */
export async function readBounded(file: string, most: number, seen?: SeenFile): Promise<Uint8Array | 'over' | 'not-a-file'> {
  let handle;
  try {
    handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (cause) {
    // ELOOP: the path is a link; anything else that cannot be opened is no file to read either.
    if ((cause as NodeJS.ErrnoException).code === 'ELOOP') return 'not-a-file';
    throw cause;
  }
  try {
    const opened = await handle.stat();
    if (!opened.isFile()) return 'not-a-file';
    if (seen !== undefined && (opened.dev !== seen.dev || opened.ino !== seen.ino)) return 'not-a-file';
    if (seen !== undefined && (await openedAt(handle.fd)) !== seen.real) return 'not-a-file';
    // Sized by what `fstat` says the file holds, plus one byte to find that it has grown, never past `most` and one: a file that
    // grew since is read on in a larger buffer, up to the same bound (the #1228 review's N5).
    let buffer = Buffer.alloc(Math.min(opened.size, most) + 1);
    let filled = 0;
    for (;;) {
      const { bytesRead } = await handle.read(buffer, filled, buffer.length - filled, filled);
      if (bytesRead === 0) break;
      filled += bytesRead;
      if (filled < buffer.length) continue;
      if (buffer.length > most) break;
      const larger = Buffer.alloc(Math.min(buffer.length * 2, most + 1));
      buffer.copy(larger, 0, 0, filled);
      buffer = larger;
    }
    return filled > most ? 'over' : new Uint8Array(buffer.subarray(0, filled));
  } finally {
    await handle.close();
  }
}
