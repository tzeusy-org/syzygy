// The stop's audit of the site (syzygy-x0j4.19). A session is confined to its working directory by the session tool's options
// alone, proven per tool version; this is the check that does not rest on them: at the stop, `site/` may hold only what
// publication and the command wrote there, as they wrote it, and anything else is left out of the manifest and the record and
// stops the run *recipe defect* (PEX-REQ-051).
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, readFile, readdir } from 'node:fs/promises';
import * as path from 'node:path';
import type { StopReason } from '@syzygy/polaris-explanation';

const digest = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** Whether `directory` is a real directory under `root`, every directory between them real too: none a link, none anything else.
 * With `create`, a missing one is made, one level at a time, and checked again. `root` is the operator's output directory, taken
 * as given; a session that escaped its working directory may have put a link anywhere below it, and a write through a parent
 * that is a link would land outside `root` (syzygy-x0j4.19, review S1). */
export async function realDirectoryUnder(root: string, directory: string, create = false): Promise<boolean> {
  const relative = path.relative(root, directory);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return false;
  let at = root;
  for (const segment of relative === '' ? [] : relative.split(path.sep)) {
    at = path.join(at, segment);
    let stats;
    try {
      stats = await lstat(at);
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== 'ENOENT' || !create) return false;
      try {
        await mkdir(at);
        stats = await lstat(at);
      } catch {
        return false;
      }
    }
    if (stats.isSymbolicLink() || !stats.isDirectory()) return false;
  }
  return true;
}

/** Every regular file under `site`, by its path with `/` between segments, read through real directories only: no link is
 * followed or read, and an entry that cannot be read is passed over. Nothing when the site is not a real directory under its
 * parent (review S1: the coach's packet is built from what this answers). */
export async function siteRegularFiles(site: string): Promise<readonly { readonly name: string; readonly bytes: Uint8Array }[]> {
  const found: { name: string; bytes: Uint8Array }[] = [];
  if (!(await realDirectoryUnder(path.dirname(site), site))) return found;
  const walk = async (relative: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(relative === '' ? site : path.join(site, ...relative.split('/')), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))) {
      const name = relative === '' ? entry.name : `${relative}/${entry.name}`;
      if (entry.isDirectory()) {
        await walk(name);
      } else if (entry.isFile()) {
        try {
          found.push({ name, bytes: await readFile(path.join(site, ...name.split('/')), { flag: constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK }) });
        } catch {
          // Gone, or swapped for a link, since it was listed: not read.
        }
      }
    }
  };
  await walk('');
  return found;
}

/** What `site/` holds beyond what publication and the command wrote there (syzygy-x0j4.19): a file neither wrote, one whose bytes
 * differ from what was written, a written file that is not there as a regular file, and any entry that is neither a regular file
 * nor a directory holding a written file. A session is confined to its working directory by the tool's options alone; this
 * finds, at the stop, a write that reached the site some other way. A shell page (`rewritten`) is replaced at the stop, so
 * what stands at its path, unless a directory, is not judged. The walk is the audit's own: it never follows a link (a link is
 * foreign, whatever it points to), and an entry it cannot read is foreign too. A site that is itself not a real directory is
 * foreign whole, named `.`. Answers the paths the site may publish, with their digests, and the paths it may not. */
export async function auditSite(
  site: string,
  written: Readonly<Record<string, string>>,
  rewritten: readonly string[],
): Promise<{ readonly pages: Record<string, string>; readonly foreign: readonly string[] }> {
  const pages: Record<string, string> = {};
  const foreign = new Set<string>();
  const directories = new Set<string>();
  for (const name of Object.keys(written)) {
    for (let parent = path.posix.dirname(name); parent !== '.'; parent = path.posix.dirname(parent)) directories.add(parent);
  }
  if (!(await realDirectoryUnder(path.dirname(site), site, true))) {
    foreign.add('.');
  } else {
    const walk = async (relative: string): Promise<void> => {
      let entries;
      try {
        entries = await readdir(relative === '' ? site : path.join(site, ...relative.split('/')), { withFileTypes: true });
      } catch {
        foreign.add(relative === '' ? '.' : relative);
        return;
      }
      for (const entry of entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))) {
        const name = relative === '' ? entry.name : `${relative}/${entry.name}`;
        const file = path.join(site, ...name.split('/'));
        let stats;
        try {
          stats = await lstat(file);
        } catch {
          foreign.add(name);
          continue;
        }
        if (stats.isSymbolicLink()) {
          // A link is never followed, and never judged by what it points to: it is foreign, wherever it stands.
          foreign.add(name);
          continue;
        }
        if (stats.isDirectory()) {
          if (!directories.has(name)) foreign.add(name);
          await walk(name);
          continue;
        }
        // A shell page is written again, whole, once the stop is known: the rename replaces a file standing there.
        if (rewritten.includes(name)) continue;
        if (stats.isFile() && Object.hasOwn(written, name)) {
          let found: string | undefined;
          try {
            found = digest(await readFile(file, { flag: constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK }));
          } catch {
            found = undefined;
          }
          if (found !== undefined && found === written[name]) {
            pages[name] = found;
            continue;
          }
        }
        foreign.add(name);
      }
    };
    await walk('');
  }
  for (const name of Object.keys(written)) if (!Object.hasOwn(pages, name)) foreign.add(name);
  return { pages, foreign: [...foreign].sort() };
}

/** The stop once the site's audit is in: unchanged when the site holds only what was written; else *recipe defect* naming the
 * paths, unless a stop the table ranks above it (PEX-REQ-051) already applies, whose detail then names them too. */
export function auditedStop(stop: { readonly reason: StopReason; readonly detail: string }, foreign: readonly string[]): { readonly reason: StopReason; readonly detail: string } {
  if (foreign.length === 0) return stop;
  const found = `the site holds what neither publication nor the command wrote there, or not as written, left out of the`
    + ` manifest and the record: ${foreign.join(', ')}`;
  if (stop.reason === 'evidence or access blocked' || stop.reason === 'budget exhausted') return { reason: stop.reason, detail: `${stop.detail}; ${found}` };
  return { reason: 'recipe defect', detail: found };
}
