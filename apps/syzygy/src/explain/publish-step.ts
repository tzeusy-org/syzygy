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
// What it writes, under the output directory: `candidates/<identity>/authored/` (the authored files as read) and
// `candidates/<identity>/site/` (the candidate's rendered site, staged: the coach is handed it from there). At the stop the command
// writes the kept candidate's site to `site/` (`writeSiteFiles`), so a later candidate that is not kept never reaches `site/`
// (syzygy-x0j4.6.2). It writes nothing anywhere else. A result the run already published (the same identity) is not written
// again.
import { writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { ELSEWHERE, elsewhere, readBounded, realDirectory, walkHeld } from './held-read.js';
import { realDirectoryUnder } from './site-audit.js';
import { publish, type AdmittedSource, type AuthoredFile, type ConstructList, type Disclosure, type Publication, type Unknown, type WithheldItem } from '@syzygy/polaris-explanation';

/** Where a stand-in's recorded author result is read from, under the `--stand-in` directory. */
export const STAND_IN_AUTHOR_OUT = path.join('author', 'out');

/** The most an author's result may hold, read before any of it is: past either, the result is not read and is no candidate. */
export const OUT_LIMITS = { files: 1_000, bytes: 32 * 1024 * 1024 } as const;

/** What an author's result holds by its entries' sizes, without reading any: the entries and bytes seen, and whether either passed
 * its limit (the walk stops there). A directory that does not exist holds nothing. The walk holds each directory open where it
 * meant it (`walkHeld`): `real` is where `root` must be, so a directory swapped for a link is counted as one entry, never listed
 * or descended (syzygy-x0j4.32), and a root that is not there throws (`ELSEWHERE`). */
export async function measureOut(root: string, real: string): Promise<{ readonly entries: number; readonly bytes: number; readonly over: boolean }> {
  let entries = 0;
  let bytes = 0;
  const walked = await walkHeld(root, real, (entry) => {
    if (entry.kind === 'unseen') throw entry.cause;
    entries += 1;
    if (entry.kind === 'file') bytes += entry.stats.size;
    return entries > OUT_LIMITS.files || bytes > OUT_LIMITS.bytes;
  });
  if (walked === 'elsewhere') throw elsewhere(root);
  return { entries, bytes, over: walked === 'stopped' };
}

/** Why a result past `OUT_LIMITS` is not read. */
export const OUT_LIMIT_REASON = `its out/ holds more than ${OUT_LIMITS.files} entries or ${OUT_LIMITS.bytes} bytes`;


/** Every regular file under `directory`, by its path relative to it with `/` between segments, or why they cannot be read.
 * A link or any other entry that is not a regular file or a directory is not read: it is answered as a fault, since an author's
 * result is files. */
export async function readAuthorOut(directory: string): Promise<readonly AuthoredFile[] | { readonly fault: string }> {
  const files: AuthoredFile[] = [];
  let left = OUT_LIMITS.bytes;
  const unreadable = (at: string, cause: unknown): string =>
    `the stand-in author result ${at} cannot be read (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})`;
  // The walk's anchor: the result directory's real path, taken once, before the walk; every directory under it is held open
  // where the walk meant it, so a file is read only where the walk meant it to be (x0j4.22, the #1226 review's S2), and a
  // directory swapped for a link is never listed (x0j4.32).
  let anchor: string;
  try {
    anchor = await realDirectory(directory);
    if ((await measureOut(directory, anchor)).over) return { fault: `the author result ${directory} is not read: ${OUT_LIMIT_REASON}` };
  } catch (cause) {
    return { fault: unreadable(directory, cause) };
  }
  let fault: string | undefined;
  let walked;
  try {
    walked = await walkHeld(directory, anchor, async (entry) => {
      if (entry.kind === 'unseen') {
        fault = unreadable(path.join(directory, entry.path), entry.cause);
        return true;
      }
      if (entry.kind === 'directory') return false;
      const bytes = entry.kind === 'file' ? await readBounded(entry.at, left, entry.seen) : 'not-a-file';
      if (bytes === 'over') fault = `the author result ${directory} is not read: ${OUT_LIMIT_REASON}`;
      else if (bytes === 'not-a-file') fault = `the stand-in author result holds ${entry.path}, which is not a regular file`;
      else {
        left -= bytes.length;
        files.push({ path: entry.path, bytes });
      }
      return fault !== undefined;
    });
  } catch (cause) {
    return { fault: unreadable(directory, cause) };
  }
  if (walked === 'absent' || walked === 'elsewhere') return { fault: unreadable(directory, { code: walked === 'absent' ? 'ENOENT' : ELSEWHERE }) };
  return fault === undefined ? files : { fault };
}

/** Whether a write failed because something stands at the path or in place of one of its directories. */
function isPathConflict(cause: unknown): boolean {
  const code = (cause as { readonly code?: unknown } | null)?.code;
  return code === 'EEXIST' || code === 'ENOTDIR' || code === 'EISDIR';
}

/** Where a candidate's rendered site is staged, under the output directory. */
export const stagedSite = (out: string, candidate: string): string => path.join(out, 'candidates', candidate, 'site');

/** Writes a site's files under `directory` (under `out`), each created whole (`wx`) through real directories only: a file or link
 * already standing at a path, or a parent that is not a real directory, is left as it is, and the stop's audit names it. */
export async function writeSiteFiles(out: string, directory: string, files: Readonly<Record<string, string>>): Promise<void> {
  for (const [name, text] of Object.entries(files)) {
    const target = path.join(directory, ...name.split('/'));
    // A parent that is not a real directory was put there some other way: nothing is written through it, and the stop's audit
    // names it and the page that is then missing.
    if (!(await realDirectoryUnder(out, path.dirname(target), true))) continue;
    try {
      await writeFile(target, text, { flag: 'wx' });
    } catch (cause) {
      // Something already stands where publication writes (syzygy-x0j4.19): nothing that ran before this step writes there, so it
      // was put there some other way. It is left as it is, and the stop's audit of the site records the path, never its bytes.
      if (!isPathConflict(cause)) throw cause;
    }
  }
}

/** Publishes `authored` and writes the candidate's authored files and its staged site under `out`; when `known` holds the
 * candidate's identity, the run published it already, and nothing is written. */
export async function publishCandidate(input: {
  readonly out: string;
  readonly commandPages: Readonly<Record<'source.html' | 'disclosure.html', string>>;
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
  /** The identities the run has published already. */
  readonly known?: readonly string[];
}): Promise<Publication> {
  const publication = publish({
    commit: input.commit, recipeIdentity: input.recipeIdentity, constructs: input.constructs, authored: input.authored, disclosure: input.disclosure,
    commandPages: input.commandPages, source: input.source, provider: input.provider, ...(input.withheld === undefined ? {} : { withheld: input.withheld }),
  });
  if (input.known?.includes(publication.candidate) === true) return publication;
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
  await writeSiteFiles(input.out, stagedSite(input.out, publication.candidate), publication.files);
  return publication;
}
