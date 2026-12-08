// The stop's audit of the site (syzygy-x0j4.19). A session is confined to its working directory by the session tool's options
// alone, proven per tool version; this is the check that does not rest on them: at the stop, `site/` may hold only what
// publication and the command wrote there, as they wrote it, and anything else is left out of the manifest and the record and
// stops the run *recipe defect* (PEX-REQ-051).
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir } from 'node:fs/promises';
import * as path from 'node:path';
import type { StopReason } from '@syzygy/polaris-explanation';

const digest = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** What `site/` holds beyond what publication and the command wrote there (syzygy-x0j4.19): a file neither wrote, one whose bytes
 * differ from what was written, a written file that is not there as a regular file, and any entry that is neither a regular file
 * nor a directory holding a written file. A session is confined to its working directory by the tool's options alone; this
 * finds, at the stop, a write that reached the site some other way. A shell page (`rewritten`) is replaced at the stop, so
 * what stands at its path, unless a directory, is not judged. Answers the paths the site may publish, with their digests, and the paths it may not. */
export async function auditSite(
  site: string,
  written: Readonly<Record<string, string>>,
  rewritten: readonly string[],
): Promise<{ readonly pages: Record<string, string>; readonly foreign: readonly string[] }> {
  const pages: Record<string, string> = {};
  const foreign = new Set<string>();
  const directories = new Set<string>();
  await mkdir(site, { recursive: true });
  for (const name of Object.keys(written)) {
    for (let parent = path.posix.dirname(name); parent !== '.'; parent = path.posix.dirname(parent)) directories.add(parent);
  }
  const names = (await readdir(site, { recursive: true, encoding: 'utf8' })).map((name) => name.split(path.sep).join('/')).sort();
  for (const name of names) {
    const stats = await lstat(path.join(site, name));
    if (stats.isDirectory() && directories.has(name)) continue;
    // A shell page is written again, whole, once the stop is known: the rename replaces a file or a link standing there.
    if (!stats.isDirectory() && rewritten.includes(name)) continue;
    if (stats.isFile() && Object.hasOwn(written, name)) {
      const found = digest(await readFile(path.join(site, name)));
      if (found === written[name]) {
        pages[name] = found;
        continue;
      }
    }
    foreign.add(name);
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
