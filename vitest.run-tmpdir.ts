// One temp root per Vitest run (syzygy-3efd.98). On 2026-11-29 a day of test and mutation runs filled /tmp's inode table with
// 5,678 directories: fixture trees of workers killed by a timeout or a mutant, Python selftest scratch, Vitest's own per-project
// directory and Chrome profiles. Each was made under the temp directory and removed only on the path its maker expected. Here the
// run's main process, while Vitest loads this config and before it builds a project or starts a worker, makes one directory and
// points TMPDIR (and TMP, TEMP) at it, so everything the run, its workers and their child processes make with the system temp
// directory lands inside it. The directory goes when the main process exits, on success, failure or interruption; a run killed
// outright leaves this one directory, which the next run removes once its owner process is gone.

import { lstatSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { RUN_ROOT_WITH_OWNER, ownedRunRootPrefix, removeFixturesOfDeadProcesses } from './apps/three-surface-poc/src/fixture-directories.ts';

const ROOT_KEY = 'SYZYGY_VITEST_RUN_ROOT';
const PARENT_KEY = 'SYZYGY_VITEST_RUN_PARENT';
const TEMP_KEYS = ['TMPDIR', 'TMP', 'TEMP'] as const;

/** Names a run root holds by design, not by a leak: Node's compile cache, and Vitest's per-project directory, a 21-character id
 * that Vitest itself removes when it closes the project, after the leftover census runs. */
const BY_DESIGN = /^(?:node-compile-cache|[A-Za-z0-9_-]{21})$/;

/** Makes this process's run root, or returns it when this process already made one (Vitest may evaluate its config twice). A
 * nested Vitest started by a test inherits the outer root as its temp directory and makes its own root inside it; a worker that
 * imports the config makes none. */
export function enterRunRoot(): string | undefined {
  // A test that imports the config runs this in a worker, whose temp directory is already the run's root.
  if (process.env['VITEST_WORKER_ID'] !== undefined) return undefined;
  const inherited = process.env[ROOT_KEY];
  if (inherited !== undefined && ownerOf(inherited) === process.pid) return inherited;
  const parent = realpathSync(tmpdir());
  removeFixturesOfDeadProcesses(parent, RUN_ROOT_WITH_OWNER);
  removeFixturesOfDeadProcesses(parent); // fixture trees from runs made before run roots existed
  const root = mkdtempSync(join(parent, ownedRunRootPrefix()));
  process.env[ROOT_KEY] = root;
  process.env[PARENT_KEY] = parent;
  for (const key of TEMP_KEYS) process.env[key] = root;
  // First among the exit listeners: Vitest's own exit listener calls process.exit() when a run ends without closing (a failed
  // teardown, an interrupt), and that ends the process before any listener after it runs.
  process.prependOnceListener('exit', () => removeRunRoot(root));
  return root;
}

/** Removes a run root and everything in it; never throws, since it runs as the process exits. */
export function removeRunRoot(root: string): void {
  try {
    rmSync(root, { recursive: true, force: true });
  } catch {
    // The next run's sweep removes it once this process is gone.
  }
}

/** The entries a run root holds that no maker removed: every name but the by-design ones, each with its type. */
export function runRootLeftovers(root: string): string[] {
  let names: string[];
  try {
    names = readdirSync(root).sort();
  } catch {
    return [];
  }
  return names.filter((name) => !BY_DESIGN.test(name)).map((name) => {
    try {
      return lstatSync(join(root, name)).isDirectory() ? `${name}/` : name;
    } catch {
      return name;
    }
  });
}

/** The run root this process made, if any. */
export const currentRunRoot = (): string | undefined => {
  const root = process.env[ROOT_KEY];
  return root !== undefined && ownerOf(root) === process.pid ? root : undefined;
};

/** The temp directory the run root sits in. */
export const runRootParent = (): string | undefined => process.env[PARENT_KEY];

function ownerOf(root: string): number | undefined {
  const owner = RUN_ROOT_WITH_OWNER.exec(root.slice(root.lastIndexOf('/') + 1));
  return owner === null ? undefined : Number(owner[1]);
}
