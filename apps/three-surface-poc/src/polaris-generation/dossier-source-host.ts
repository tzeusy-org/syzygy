import type { CitationRange } from './dossier-source-lines.js';

const GIT_OBJECT_ID = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u;

/** A fragment is a presentation location on a fully admitted blob. It never screens a body. */
export function githubSourceHref(base: string, revision: string, path: string, range?: CitationRange): string | undefined {
  const segments = path.split('/');
  if (GIT_OBJECT_ID.exec(revision)?.[0] !== revision || segments.some(segment => segment === '' || segment === '.' || segment === '..')) return undefined;
  if (range !== undefined && (!Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.end) || range.start < 1 || range.end < range.start)) return undefined;
  const fragment = range === undefined ? ''
    : range.start === range.end ? `#L${range.start}` : `#L${range.start}-L${range.end}`;
  try {
    const encodedPath = segments.map(segment => encodeURIComponent(segment).replace(/[!'()*]/gu,
      char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)).join('/');
    return `${base}/${revision}/${encodedPath}${fragment}`;
  } catch {
    return undefined; // An unpaired surrogate has no equivalent UTF-8 path.
  }
}

export const externalSourceRel = (target: string): string =>
  target.startsWith('https://github.com/') ? ' rel="external noreferrer"' : '';
