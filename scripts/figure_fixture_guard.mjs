// The input guard of scripts/render_figure_pngs.mjs --render (syzygy-3efd.65). The script renders only a committed figure fixture: a
// git-tracked, unmodified `.json` file directly under scripts/fixtures/figure-readability/, named by a path that resolves there with no
// symbolic link on the way. Nothing else is read, so the script cannot reach a run directory (run-*.agents/), a live run or any file a
// session wrote. The check runs before a byte of the input is read. Node built-ins only, so it needs no build.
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

/** The facts `fixtureRefusal` weighs, read from the checkout at `root`: the real path, the lexical path, the tracked fixtures and whether
 * the file differs from HEAD. This module reads none of the file's bytes; git compares it with HEAD. */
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
