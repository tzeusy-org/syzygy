// The input guard of scripts/render_figure_pngs.mjs --render (syzygy-3efd.65). The script renders only a committed figure fixture: a
// git-tracked `.json` file directly under scripts/fixtures/figure-readability/, named by a path that resolves there with no symbolic
// link on the way, and not modified in the working tree as far as `git status` can see. What the script then renders is the file's blob
// at HEAD, read from the object store (`readCommittedFixture`), never the working-tree file: a file swapped after the check, or one git
// is told to ignore (assume-unchanged, skip-worktree), is not read.
//
// Limits, stated plainly (R65-CODE notes 1-3):
// - "Committed" means committed at this checkout's HEAD. A fixture the operator, or a session working in the checkout, commits locally
//   passes; the commit is its author's, so that is accepted.
// - For a tracked path, `git status` itself reads and hashes the working-tree file when its stat data is stale. That read is git's and
//   is never shown; nothing else reads a byte before the refusal, and no byte of a refused path is ever read.
// Node built-ins only, so it needs no build.
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

export const FIXTURE_DIRECTORY = 'scripts/fixtures/figure-readability';

/** Why `requested` (as given, resolved against `cwd`) is refused as a render input, or null where it is a committed fixture. `facts` is
 * what the filesystem and git say about it; `fixtureFacts` below gathers them. Pure, so the rule is tested without a checkout. */
export function fixtureRefusal(requested, facts) {
  if (facts.realPath === null) return `${requested}: no such file`;
  const relative = path.relative(facts.root, facts.realPath).split(path.sep).join('/');
  if (relative !== facts.lexical) return `${requested}: resolves through a symbolic link to ${relative}`;
  if (relative.split('/').includes('..') || path.posix.dirname(relative) !== FIXTURE_DIRECTORY) {
    return `${requested}: not directly under ${FIXTURE_DIRECTORY}/, so it is not a committed figure fixture`;
  }
  if (!relative.endsWith('.json')) return `${requested}: not a .json fixture`;
  if (!facts.tracked.includes(relative)) return `${requested}: not tracked by git, so it is not a committed figure fixture`;
  if (facts.modified) return `${requested}: differs from its committed bytes`;
  return null;
}

/** The bytes of the admitted fixture `lexical` (a path relative to `root`, as `fixtureRefusal` admitted it) as committed at HEAD, read
 * from git's object store; refused, before reading, when the blob is larger than `maxBytes`. */
export function readCommittedFixture(root, lexical, maxBytes) {
  const spec = `HEAD:${lexical}`;
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: maxBytes + 1024 });
  if (git('cat-file', '-t', spec).trim() !== 'blob') throw new Error(`${lexical}: not a blob at HEAD`);
  const size = Number(git('cat-file', '-s', spec).trim());
  if (!(size <= maxBytes)) throw new Error(`${lexical}: ${size} bytes at HEAD, over ${maxBytes}`);
  return git('cat-file', 'blob', spec);
}

/** The facts `fixtureRefusal` weighs, read from the checkout at `root`: the real path, the lexical path, the tracked fixtures and whether
 * the file differs from HEAD. This module reads none of the file's bytes; `git status` may hash it (see the header). */
export function fixtureFacts(root, requested, cwd = process.cwd()) {
  const realRoot = fs.realpathSync(root);
  const absolute = path.resolve(fs.realpathSync(cwd), requested);
  let realPath = null;
  try { realPath = fs.realpathSync(absolute); } catch { realPath = null; }
  const lexical = path.relative(realRoot, absolute).split(path.sep).join('/');
  const git = (...args) => execFileSync('git', ['-C', realRoot, ...args], { encoding: 'utf8' });
  const tracked = git('ls-files', '-z', '--', FIXTURE_DIRECTORY).split('\0').filter((entry) => entry.length > 0);
  const modified = realPath !== null && tracked.includes(lexical) && git('status', '--porcelain', '--', lexical).length > 0;
  return { root: realRoot, realPath, lexical, tracked, modified };
}
