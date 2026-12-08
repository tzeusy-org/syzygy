// The recipe's identity (`design.md`, "The recipe"): one digest over the recipe's files, so changing any of them is a new
// recipe. The digest is SHA-256 over one line per file, sorted by path: the file's own SHA-256, two spaces, its path relative to
// the recipe directory, a line feed (the form `sha256sum` prints). A recipe with no file has no identity: it is Unknown.
import { sha256 } from '@syzygy/support';
import { unknownBecause, type Unknown } from './vocabulary.js';

export interface RecipeFile {
  /** Relative to the recipe directory, with `/` between segments. */
  readonly path: string;
  readonly bytes: Uint8Array;
}

export function recipeIdentity(files: readonly RecipeFile[]): string | Unknown {
  if (files.length === 0) return unknownBecause('the recipe directory holds no file');
  const sorted = [...files].sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  return sha256(sorted.map((file) => `${sha256(file.bytes)}  ${file.path}\n`).join(''));
}
