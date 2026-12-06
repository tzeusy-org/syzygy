const GITHUB_REPOSITORY = /^(?:https:\/\/)?github\.com\/([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)\/([a-z0-9_.-]{1,104})$/u;

/** Interprets the run's declared locator. No remote lookup is performed. */
export function githubBlobBase(locator: string | undefined): string | undefined {
  if (locator === undefined || /[^\x21-\x7e]/u.test(locator)) return undefined;
  const match = GITHUB_REPOSITORY.exec(locator.toLowerCase());
  if (match === null) return undefined;
  const owner = match[1]!;
  const repository = match[2]!.replace(/\.git$/u, '');
  if (repository === '' || repository.length > 100 || repository === '.' || repository === '..') return undefined;
  return `https://github.com/${owner}/${repository}/blob`;
}
