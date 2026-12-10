// The working-directory checker over a run's files (syzygy-x0j4.14; `tasks.md` milestone 1: a real author attempt "whose working
// directory, listed by the checker, holds no file outside the admitted set and the recipe"). It reads a run record and the recipe
// directory itself, never through the command, confirms the recipe it read is the one the record names by identity, and answers
// the core's findings over every attempt's listings (`working-directory.ts`). No finding means every listed working directory held
// what it should have: the admitted set, the files the run recorded it built (for an author attempt, also the recipe and hand-over
// the checker derives), and an empty `out/`, unchanged outside `out/` at the end. A listing, or an account of what the run built,
// that the record holds as Unknown is a finding, and so is an attempt whose record holds none.
import { readFile, readdir } from 'node:fs/promises';
import * as path from 'node:path';
import { recipeIdentity, workingDirectoryFindings, type RecipeFile, type RunRecord } from '@syzygy/polaris-explanation';

/** Every regular file under `directory`, by its path under it with `/` separators. */
async function recipeFiles(directory: string): Promise<RecipeFile[]> {
  const files: RecipeFile[] = [];
  for (const entry of (await readdir(directory, { recursive: true, withFileTypes: true })).filter((each) => each.isFile())) {
    const full = path.join(entry.parentPath, entry.name);
    files.push({ path: path.relative(directory, full).split(path.sep).join('/'), bytes: await readFile(full) });
  }
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** The findings over the run record `recordFile`, against the recipe under `recipeDirectory` (the record's own recipe path when
 * not given). */
export async function checkWorkingDirectories(recordFile: string, recipeDirectory?: string): Promise<readonly string[]> {
  const record = JSON.parse(await readFile(recordFile, 'utf8')) as RunRecord;
  const directory = recipeDirectory ?? record.configuration.recipe;
  const recipe = await recipeFiles(directory);
  const identity = recipeIdentity(recipe);
  const recorded = record.recipe.identity;
  const findings: string[] = [];
  if (typeof recorded !== 'string') findings.push(`the run record names no recipe identity (${recorded.unknown}), so the recipe read cannot be confirmed as the run's`);
  else if (identity !== recorded) findings.push(`the recipe read from ${directory} (identity ${typeof identity === 'string' ? identity : `Unknown: ${identity.unknown}`}) is not the one the run used (identity ${recorded})`);
  if (record.attempts.length === 0) findings.push('the run record holds no session attempt, so no working directory was listed');
  // A record written before the listings were (syzygy-x0j4.14) holds none: each such attempt is a finding, never read as clean.
  const listed = record.attempts.filter((attempt) => attempt.workingDirectory !== undefined);
  for (const attempt of record.attempts) {
    if (attempt.workingDirectory === undefined) findings.push(`${attempt.attempt}: the run record holds no listing of its working directory (a record written before syzygy-x0j4.14)`);
  }
  // A listing without the run's account of what it built (a record written between syzygy-x0j4.14 and the #1231 review's S1)
  // cannot be held to it: that is Unknown, never clean.
  const accounted = listed.map((attempt) => attempt.workingDirectory.built !== undefined ? attempt : {
    ...attempt,
    workingDirectory: { ...attempt.workingDirectory, built: { unknown: 'the run record holds no account of what the run built' } },
  });
  return [...findings, ...workingDirectoryFindings({ admitted: record.admitted, attempts: accounted, sends: Array.isArray(record.sends) ? record.sends : [] }, recipe)];
}
