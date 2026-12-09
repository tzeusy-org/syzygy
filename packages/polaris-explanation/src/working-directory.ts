// What each session attempt's working directory held, and the checker of it (syzygy-x0j4.14: `tasks.md` milestone 1's
// acceptance, "whose working directory, listed by the checker, holds no file outside the admitted set and the recipe";
// PEX-REQ-003's oracle, "every file in every working directory is either a file of the admitted set, equal to it by digest, or
// one the capability built"). The command lists the directory twice: at the hand-over, by the same walk whose entries the egress
// check judges before the send is recorded, and at the step's end, after the session's process ended and before intake removes
// the directory. Each listing names paths, kinds, sizes and digests, never content, and every path in it passed the run's
// generated-text screen (PEX-REQ-002): a name the screen withholds is recorded as the withheld marker, flagged, so the checker
// can say where a name was withheld without the name. The coach's hand-over listing is its packet manifest (syzygy-x0j4.35).
// Beside the listings the record keeps what the run built into the directory, by path and digest, for every role: the checker
// holds every hand-over to it, and an author attempt's to the recipe and hand-over the checker derives itself (the #1231 review's
// S1: a coach or escalation hand-over was held to nothing past source/ and out/).
//
// The checker reads only the record and the recipe's files. It answers findings, each a sentence; none means the directory held
// what it should have, and an Unknown listing is a finding, never clean (VIS-2).
import { sha256 } from '@syzygy/support';
import type { RecipeFile } from './recipe-identity.js';
import type { AdmittedFile } from './source-preparation.js';
import { authorHandover, HANDOVER_FILE, type AttemptRecord } from './session.js';
import type { SendRecord } from './egress.js';
import { isUnknown, type Unknown } from './vocabulary.js';

/** The directory under a working directory that an attempt writes its result in, the only place its result is read from. */
export const OUT_DIRECTORY = 'out';

/** One entry of a working directory as the command listed it. A file carries its size and digest; a directory or anything else
 * (a link, a device) carries neither. `nameWithheld` marks an entry whose path the screen withheld: its path is then the
 * withheld marker, under `out/` when it stood there. */
export interface ListedEntry {
  readonly path: string;
  readonly kind: 'file' | 'directory' | 'other';
  readonly size?: number;
  readonly sha256?: string;
  readonly nameWithheld?: true;
}

export type WorkingListing = readonly ListedEntry[];

/** An attempt's working directory: what the run built into it besides `source/` and `out/` (Unknown with why when the run
 * holds no account of it), and the directory as listed at the hand-over and at the step's end, each Unknown with why when it was
 * not listed whole. */
export interface WorkingDirectoryRecord {
  readonly built: readonly BuiltExpectation[] | Unknown;
  readonly handedOver: WorkingListing | Unknown;
  readonly atEnd: WorkingListing | Unknown;
}

/** A file the run built into a working directory, besides `source/` and `out/`: by path and digest. */
export interface BuiltExpectation {
  readonly path: string;
  readonly sha256: string;
}

const SOURCE = 'source';
const underOut = (entry: ListedEntry): boolean => entry.path === OUT_DIRECTORY || entry.path.startsWith(`${OUT_DIRECTORY}/`);
const describe = (entry: ListedEntry): string => `${entry.path} (${entry.kind}${entry.kind === 'file' ? `, ${entry.size} bytes, sha256 ${entry.sha256}` : ''})`;
const same = (a: ListedEntry, b: ListedEntry): boolean =>
  a.path === b.path && a.kind === b.kind && a.size === b.size && a.sha256 === b.sha256 && a.nameWithheld === b.nameWithheld;

/** The directories a set of file paths lies under, each by its path. */
function ancestors(paths: Iterable<string>): Set<string> {
  const found = new Set<string>();
  for (const file of paths) {
    const segments = file.split('/');
    for (let at = 1; at < segments.length; at += 1) found.add(segments.slice(0, at).join('/'));
  }
  return found;
}

/** What the run builds for an author attempt besides `source/` and `out/`: each recipe file under `recipe/`, and the hand-over,
 * which says so when the attempt was given the author's view (`view`). The view itself is in no file the run builds: it is bound
 * in only inside the attempt's namespace, so it is in neither listing. */
export function authorExpectation(attempt: string, recipe: readonly RecipeFile[], view = false): readonly BuiltExpectation[] {
  return [
    ...recipe.map((file) => ({ path: `recipe/${file.path}`, sha256: sha256(file.bytes) })),
    { path: HANDOVER_FILE, sha256: sha256(authorHandover(attempt, view)) },
  ];
}

/**
 * The findings about one attempt's working directory. What the run recorded it built must be stated, and, when `derived` is given
 * (an author attempt: the recipe and its hand-over, as the checker derives them), equal to it by path and digest. At the
 * hand-over: `source/` holds exactly the admitted set, each file equal to it by digest; `out/` is an empty directory; nothing is
 * other than a file or a directory; no name was withheld; the files outside `source/` and `out/` are exactly the ones the run
 * recorded it built, by digest; and the directories exactly the ones those and the admitted files lie under, with `out/`. At the
 * end: every entry outside `out/` is as it was handed over, none added and none gone, and `out/` is still a directory.
 */
export function attemptDirectoryFindings(
  attempt: AttemptRecord,
  admitted: readonly AdmittedFile[] | Unknown,
  derived?: readonly BuiltExpectation[],
): readonly string[] {
  const findings: string[] = [];
  const say = (text: string): void => { findings.push(`${attempt.attempt}: ${text}`); };
  const { built, handedOver, atEnd } = attempt.workingDirectory;
  if (isUnknown(admitted)) say(`the admitted set is Unknown (${admitted.unknown}), so source/ cannot be checked`);
  if (isUnknown(built)) {
    say(`what the run built for the ${attempt.role} is Unknown (${built.unknown}), so the hand-over's files outside source/ and out/ cannot be checked`);
  } else if (derived !== undefined) {
    const recorded = new Map(built.map((file) => [file.path, file.sha256]));
    const expected = new Map(derived.map((file) => [file.path, file.sha256]));
    for (const [file, digest] of expected) {
      const listed = recorded.get(file);
      if (listed === undefined) say(`the run's record of what it built lacks ${file}, which the recipe and hand-over give`);
      else if (listed !== digest) say(`the run's record of what it built holds ${file} as sha256 ${listed}, where the recipe and hand-over give ${digest}`);
    }
    for (const file of recorded.keys()) if (!expected.has(file)) say(`the run's record of what it built holds ${file}, which the recipe and hand-over do not give`);
  }
  if (isUnknown(handedOver)) {
    say(handedOver.unknown);
  } else {
    for (const entry of handedOver) {
      if (entry.nameWithheld === true) say(`the hand-over held an entry whose name the screen withheld (${describe(entry)})`);
      else if (entry.kind === 'other') say(`the hand-over held ${describe(entry)}, which is neither a file nor a directory`);
    }
    const files = handedOver.filter((entry) => entry.kind === 'file');
    if (!isUnknown(admitted)) {
      const listed = new Map(files.filter((entry) => entry.path.startsWith(`${SOURCE}/`)).map((entry) => [entry.path.slice(SOURCE.length + 1), entry]));
      for (const file of admitted) {
        const entry = listed.get(file.path);
        if (entry === undefined) say(`the hand-over's source/ lacks the admitted file ${file.path}`);
        else if (entry.sha256 !== file.sha256) say(`the hand-over's source/${file.path} differs from the admitted file (sha256 ${entry.sha256}, admitted ${file.sha256})`);
      }
      const admittedPaths = new Set(admitted.map((file) => file.path));
      for (const [relative, entry] of listed) if (!admittedPaths.has(relative)) say(`the hand-over's source/ holds ${describe(entry)}, which is not a file of the admitted set`);
    }
    const out = handedOver.filter(underOut);
    if (!out.some((entry) => entry.path === OUT_DIRECTORY && entry.kind === 'directory')) say('the hand-over held no out/ directory');
    for (const entry of out) if (entry.path !== OUT_DIRECTORY) say(`the hand-over's out/ was not empty: it held ${describe(entry)}`);
    if (!isUnknown(built)) {
      const expected = new Map(built.map((file) => [file.path, file.sha256]));
      for (const entry of files) {
        if (entry.path.startsWith(`${SOURCE}/`) || underOut(entry)) continue;
        const digest = expected.get(entry.path);
        if (digest === undefined) say(`the hand-over held ${describe(entry)}, which is neither admitted nor one the run builds`);
        else if (digest !== entry.sha256) say(`the hand-over's ${entry.path} differs from the one the run builds (sha256 ${entry.sha256}, expected ${digest})`);
      }
      const present = new Set(files.map((entry) => entry.path));
      for (const file of built) if (!present.has(file.path)) say(`the hand-over lacks ${file.path}, which the run builds`);
      const directories = ancestors([...built.map((file) => file.path), ...(isUnknown(admitted) ? [] : admitted.map((file) => `${SOURCE}/${file.path}`))]);
      directories.add(OUT_DIRECTORY);
      for (const entry of handedOver) {
        if (entry.kind === 'directory' && !directories.has(entry.path)) say(`the hand-over held the directory ${entry.path}, which the run does not build`);
      }
    }
  }
  if (isUnknown(atEnd)) {
    say(atEnd.unknown);
  } else if (!isUnknown(handedOver)) {
    const before = handedOver.filter((entry) => !underOut(entry));
    const after = atEnd.filter((entry) => !underOut(entry));
    for (const entry of before) {
      const now = after.find((candidate) => candidate.path === entry.path);
      if (now === undefined) say(`at the step's end ${entry.path} was gone`);
      else if (!same(entry, now)) say(`at the step's end ${entry.path} had changed: ${describe(now)}, handed over as ${describe(entry)}`);
    }
    for (const entry of after) {
      if (!before.some((candidate) => candidate.path === entry.path)) say(`at the step's end the working directory held ${describe(entry)} outside out/, which was not handed over`);
    }
    if (!atEnd.some((entry) => entry.path === OUT_DIRECTORY && entry.kind === 'directory')) say("at the step's end out/ was no longer a directory");
  }
  return findings;
}

/** The findings about every attempt's working directory in a run: every attempt's against what the run recorded it built, and an
 * author attempt's record of that against the recipe as the checker reads it, with the hand-over of the author's view when the
 * attempt's send record says it carried the view. */
export function workingDirectoryFindings(
  record: { readonly admitted: readonly AdmittedFile[] | Unknown; readonly attempts: readonly AttemptRecord[]; readonly sends?: readonly SendRecord[] },
  recipe: readonly RecipeFile[],
): readonly string[] {
  const viewed = new Set((record.sends ?? []).filter((send) => send.authorView).map((send) => send.attempt));
  return record.attempts.flatMap((attempt) =>
    attemptDirectoryFindings(attempt, record.admitted, attempt.role === 'author' ? authorExpectation(attempt.attempt, recipe, viewed.has(attempt.attempt)) : undefined));
}
