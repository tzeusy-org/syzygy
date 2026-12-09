// The publish step of `syzygy explain` (`design.md`, "A run's states", Publish; syzygy-x0j4.4.3, tasks 1.6 to 1.9): it reads
// one candidate's authored files, hands them to the core's publication with the recipe's closed list, and writes what the core
// answers into the output directory. The core decides what is admitted, refused, marked and checked; this module only reads and
// writes files.
//
// Where the authored files come from. This version has no author session: the only candidate a run publishes is a recorded
// author result handed in by `--stand-in <dir>`, read from `<dir>/author/out/`, the same place a session's result is read from
// (`design.md`, "The sessions": "What the author returns"). The session runner (tasks 1.17 and 1.18) puts a session behind the
// same interface; until then a stand-in's files are read directly, and no working directory or send record is made, because
// nothing is sent.
//
// What it writes, under the output directory: `candidates/<identity>/authored/` (the authored files as read) and `site/` (the
// published site). It writes nothing anywhere else.
import { constants } from 'node:fs';
import { lstat, open, readdir, readlink, realpath, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { realDirectoryUnder } from './site-audit.js';
import { publish, type AdmittedSource, type AuthoredFile, type ConstructList, type Disclosure, type Publication, type Unknown, type WithheldItem } from '@syzygy/polaris-explanation';

/** Where a stand-in's recorded author result is read from, under the `--stand-in` directory. */
export const STAND_IN_AUTHOR_OUT = path.join('author', 'out');

/** The most an author's result may hold, read before any of it is: past either, the result is not read and is no candidate. */
export const OUT_LIMITS = { files: 1_000, bytes: 32 * 1024 * 1024 } as const;

/** What an author's result holds by its entries' sizes, without reading any: the entries and bytes seen, and whether either passed
 * its limit (the walk stops there). A directory that does not exist holds nothing. */
export async function measureOut(root: string): Promise<{ readonly entries: number; readonly bytes: number; readonly over: boolean }> {
  let entries = 0;
  let bytes = 0;
  const walk = async (directory: string): Promise<boolean> => {
    let names: string[];
    try {
      names = await readdir(directory);
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code === 'ENOENT' && directory === root) return false;
      throw cause;
    }
    for (const name of names) {
      const stats = await lstat(path.join(directory, name));
      entries += 1;
      if (stats.isFile()) bytes += stats.size;
      if (entries > OUT_LIMITS.files || bytes > OUT_LIMITS.bytes) return true;
      if (stats.isDirectory() && await walk(path.join(directory, name))) return true;
    }
    return false;
  };
  const over = await walk(root);
  return { entries, bytes, over };
}

/** Why a result past `OUT_LIMITS` is not read. */
export const OUT_LIMIT_REASON = `its out/ holds more than ${OUT_LIMITS.files} entries or ${OUT_LIMITS.bytes} bytes`;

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
    const buffer = Buffer.alloc(most + 1);
    let filled = 0;
    while (filled < buffer.length) {
      const { bytesRead } = await handle.read(buffer, filled, buffer.length - filled, filled);
      if (bytesRead === 0) break;
      filled += bytesRead;
    }
    return filled > most ? 'over' : new Uint8Array(buffer.subarray(0, filled));
  } finally {
    await handle.close();
  }
}

/** Every regular file under `directory`, by its path relative to it with `/` between segments, or why they cannot be read.
 * A link or any other entry that is not a regular file or a directory is not read: it is answered as a fault, since an author's
 * result is files. */
export async function readAuthorOut(directory: string): Promise<readonly AuthoredFile[] | { readonly fault: string }> {
  const files: AuthoredFile[] = [];
  let left = OUT_LIMITS.bytes;
  // The walk's anchor: the result directory's real path, taken once, before the walk. A file is read only where the walk meant
  // it to be under that path (x0j4.22, the #1226 review's S2).
  let anchor: string;
  try {
    if ((await measureOut(directory)).over) return { fault: `the author result ${directory} is not read: ${OUT_LIMIT_REASON}` };
    anchor = await realDirectory(directory);
  } catch (cause) {
    return { fault: `the stand-in author result ${directory} cannot be read (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})` };
  }
  const walk = async (relative: string): Promise<string | undefined> => {
    let names: string[];
    try {
      names = (await readdir(path.join(directory, relative))).sort();
    } catch (cause) {
      return `the stand-in author result ${path.join(directory, relative)} cannot be read (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})`;
    }
    for (const name of names) {
      const entry = relative === '' ? name : `${relative}/${name}`;
      const stats = await lstat(path.join(directory, entry));
      if (stats.isDirectory()) {
        const fault = await walk(entry);
        if (fault !== undefined) return fault;
      } else if (stats.isFile()) {
        const bytes = await readBounded(path.join(directory, entry), left, { dev: stats.dev, ino: stats.ino, real: path.join(anchor, ...entry.split('/')) });
        if (bytes === 'over') return `the author result ${directory} is not read: ${OUT_LIMIT_REASON}`;
        if (bytes === 'not-a-file') return `the stand-in author result holds ${entry}, which is not a regular file`;
        left -= bytes.length;
        files.push({ path: entry, bytes });
      } else {
        return `the stand-in author result holds ${entry}, which is not a regular file`;
      }
    }
    return undefined;
  };
  const fault = await walk('');
  return fault === undefined ? files : { fault };
}

/** Whether a write failed because something stands at the path or in place of one of its directories. */
function isPathConflict(cause: unknown): boolean {
  const code = (cause as { readonly code?: unknown } | null)?.code;
  return code === 'EEXIST' || code === 'ENOTDIR' || code === 'EISDIR';
}

/** Publishes `authored` and writes the candidate's authored files and the site under `out`. */
export async function publishCandidate(input: {
  readonly out: string;
  readonly commit: string;
  readonly recipeIdentity: string | undefined;
  readonly constructs: ConstructList | { readonly fault: string };
  readonly authored: readonly AuthoredFile[];
  readonly disclosure: Disclosure;
  /** The source the run admitted at the pin (syzygy-x0j4.4.4): evidence references resolve against it. */
  readonly source: AdmittedSource;
  readonly provider: string | Unknown;
  /** The run's redaction entries for the attempt whose result this is (syzygy-x0j4.13). */
  readonly withheld?: readonly WithheldItem[];
}): Promise<Publication> {
  const publication = publish({
    commit: input.commit, recipeIdentity: input.recipeIdentity, constructs: input.constructs, authored: input.authored, disclosure: input.disclosure,
    source: input.source, provider: input.provider, ...(input.withheld === undefined ? {} : { withheld: input.withheld }),
  });
  // Every write goes through real directories under the output directory, made one level at a time and checked, and creates its
  // file (`wx`, which follows no link standing at the path): a link planted below the output directory is never written through
  // (syzygy-x0j4.19, review S1).
  const kept = path.join(input.out, 'candidates', publication.candidate, 'authored');
  for (const file of input.authored) {
    const target = path.join(kept, ...file.path.split('/'));
    if (!(await realDirectoryUnder(input.out, path.dirname(target), true))) {
      throw new Error(`${path.dirname(target)} is not a real directory under the output directory: the candidate's authored files are not written through it`);
    }
    await writeFile(target, file.bytes, { flag: 'wx' });
  }
  const site = path.join(input.out, 'site');
  for (const [name, text] of Object.entries(publication.files)) {
    const target = path.join(site, ...name.split('/'));
    // A parent that is not a real directory was put there some other way: nothing is written through it, and the stop's audit
    // names it and the page that is then missing.
    if (!(await realDirectoryUnder(input.out, path.dirname(target), true))) continue;
    try {
      await writeFile(target, text, { flag: 'wx' });
    } catch (cause) {
      // Something already stands where publication writes (syzygy-x0j4.19): nothing that ran before this step writes there, so it
      // was put there some other way. It is left as it is, and the stop's audit of the site records the path, never its bytes.
      if (!isPathConflict(cause)) throw cause;
    }
  }
  return publication;
}
