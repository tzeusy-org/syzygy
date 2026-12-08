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
import { lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { publish, type AdmittedSource, type AuthoredFile, type ConstructList, type Disclosure, type Publication, type Unknown } from '@syzygy/polaris-explanation';

/** Where a stand-in's recorded author result is read from, under the `--stand-in` directory. */
export const STAND_IN_AUTHOR_OUT = path.join('author', 'out');

/** Every regular file under `directory`, by its path relative to it with `/` between segments, or why they cannot be read.
 * A link or any other entry that is not a regular file or a directory is not read: it is answered as a fault, since an author's
 * result is files. */
export async function readAuthorOut(directory: string): Promise<readonly AuthoredFile[] | { readonly fault: string }> {
  const files: AuthoredFile[] = [];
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
        files.push({ path: entry, bytes: await readFile(path.join(directory, entry)) });
      } else {
        return `the stand-in author result holds ${entry}, which is not a regular file`;
      }
    }
    return undefined;
  };
  const fault = await walk('');
  return fault === undefined ? files : { fault };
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
}): Promise<Publication> {
  const publication = publish({
    commit: input.commit, recipeIdentity: input.recipeIdentity, constructs: input.constructs, authored: input.authored, disclosure: input.disclosure,
    source: input.source, provider: input.provider,
  });
  const kept = path.join(input.out, 'candidates', publication.candidate, 'authored');
  for (const file of input.authored) {
    const target = path.join(kept, ...file.path.split('/'));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, file.bytes, { flag: 'wx' });
  }
  const site = path.join(input.out, 'site');
  for (const [name, text] of Object.entries(publication.files)) {
    const target = path.join(site, ...name.split('/'));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, text, { flag: 'wx' });
  }
  return publication;
}
