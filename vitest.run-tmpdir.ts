// One temp root per Vitest run (syzygy-3efd.98). On 2026-11-29 a day of test and mutation runs filled /tmp's inode table with
// 5,678 directories: fixture trees of workers killed by a timeout or a mutant, Python selftest scratch, Vitest's own per-project
// directory and Chrome profiles. Each was made under the temp directory and removed only on the path its maker expected. Here the
// run's main process, while Vitest loads this config and before it builds a project or starts a worker, makes one directory and
// points TMPDIR (and TMP, TEMP) at it, so everything the run, its workers and their child processes make with the system temp
// directory lands inside it. The directory goes when the main process exits: on success, on failure, and on SIGINT, SIGTERM or
// SIGHUP. A run killed outright (SIGKILL) leaves this one directory, which the next run removes once its owner process is gone.

import { lstatSync, mkdirSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { removeFixturesOfDeadProcesses, runRootName, runRootOwner } from './apps/three-surface-poc/src/fixture-directories.js';

const ROOT_KEY = 'SYZYGY_VITEST_RUN_ROOT';
const PARENT_KEY = 'SYZYGY_VITEST_RUN_PARENT';
const TEMP_KEYS = ['TMPDIR', 'TMP', 'TEMP'] as const;

/** Names a run root holds by design, whatever made it: Node's compile cache, which `node` and `npx` make in any temp directory. */
export const BY_DESIGN_NAMES: readonly string[] = ['node-compile-cache'];

/** A Unix socket path holds at most 107 bytes (Linux `sun_path` is 108, with the terminating NUL). */
export const SOCKET_PATH_LIMIT = 107;

/** The longest socket path each tier is known to make under the temp directory, after the root: the dossier broker's
 * (coverage-hold-flow.test.ts) in the integration tier, Chrome's SingletonSocket (cdp-browser.ts) in the browser tiers. The unit
 * tier refuses every socket (vitest.unit-guard.setup.ts). The `XXXXXX` stand for mkdtemp's six characters. */
export const SOCKET_SUFFIXES: Readonly<Record<string, string>> = {
  integration: '/dossier-hold-broker-XXXXXX/broker.sock',
  e2e: '/org.chromium.Chromium.XXXXXX/SingletonSocket',
  live: '/org.chromium.Chromium.XXXXXX/SingletonSocket',
};

/** Makes this process's run root, or returns it when this process already made one (Vitest may evaluate its config twice).
 * - A Vitest started by a test whose environment still names the outer worker (`VITEST_WORKER_ID`) makes no root: its temp
 *   directory is the outer run's root, so its leftovers fail the outer run's census.
 * - A Vitest started with that variable removed, as run-tmpdir.test.ts does, makes its own root inside the outer one, with its own
 *   census.
 * - A worker that imports the config makes none. */
export function enterRunRoot(): string | undefined {
  if (process.env['VITEST_WORKER_ID'] !== undefined) return undefined;
  const inherited = process.env[ROOT_KEY];
  if (inherited !== undefined && runRootOwner(basename(inherited))?.pid === process.pid) return inherited;
  const parent = realpathSync(tmpdir());
  removeFixturesOfDeadProcesses(parent, runRootOwner);
  const root = join(parent, runRootName());
  makeRoot(root);
  process.env[ROOT_KEY] = root;
  process.env[PARENT_KEY] = parent;
  for (const key of TEMP_KEYS) process.env[key] = root;
  // First among the exit listeners: Vitest's own exit listener calls process.exit() when a run ends without closing (a failed
  // teardown, an interrupt), and that ends the process before any listener after it runs.
  process.prependOnceListener('exit', () => removeRunRoot(root));
  // Vitest handles SIGINT and SIGTERM by exiting; a closed terminal's SIGHUP would otherwise end the process with no exit event.
  if (process.listenerCount('SIGHUP') === 0) process.once('SIGHUP', () => process.exit(129));
  return root;
}

/** The name records this process's pid, unique among live processes in its namespace, so a directory already there is a dead
 * process's (a reused pid). It is removed when it is a directory of this user's, and the run refuses to start otherwise. */
function makeRoot(root: string): void {
  try {
    mkdirSync(root, { mode: 0o700 });
    return;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  const stat = lstatSync(root);
  const user = typeof process.getuid === 'function' ? process.getuid() : undefined;
  if (!stat.isDirectory() || (user !== undefined && stat.uid !== user)) {
    throw new Error(`${root} exists and is not a directory of this user's: the run cannot make its temp root`);
  }
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { mode: 0o700 });
}

/** Removes a run root and everything in it; never throws, since it runs as the process exits. */
export function removeRunRoot(root: string): void {
  try {
    rmSync(root, { recursive: true, force: true });
  } catch {
    // The next run's sweep removes it once this process is gone.
  }
}

/** The entries a run root holds that no maker removed: every name but the by-design ones and the `exempt` ones (Vitest's own
 * project directories, which it removes after the census runs), each with its type. */
export function runRootLeftovers(root: string, exempt: readonly string[] = []): string[] {
  let names: string[];
  try {
    names = readdirSync(root).sort();
  } catch {
    return [];
  }
  return names.filter((name) => !BY_DESIGN_NAMES.includes(name) && !exempt.includes(name)).map((name) => {
    try {
      return lstatSync(join(root, name)).isDirectory() ? `${name}/` : name;
    } catch {
      return name;
    }
  });
}

/** Why a socket of `tier` would not fit under `root`, or nothing when it fits or the tier makes none. */
export function socketBudgetRefusal(root: string, tier: string): string | undefined {
  const suffix = SOCKET_SUFFIXES[tier];
  if (suffix === undefined) return undefined;
  const length = Buffer.byteLength(root) + Buffer.byteLength(suffix);
  if (length <= SOCKET_PATH_LIMIT) return undefined;
  return `the ${tier} tier makes Unix sockets as long as ${root}${suffix} (${length} bytes), past the ${SOCKET_PATH_LIMIT}-byte `
    + `limit of a socket path; set TMPDIR to a directory of at most ${SOCKET_PATH_LIMIT - Buffer.byteLength(suffix) - Buffer.byteLength(runRootName()) - 1} bytes`;
}

/** The run root this process made, if any. */
export const currentRunRoot = (): string | undefined => {
  const root = process.env[ROOT_KEY];
  return root !== undefined && runRootOwner(basename(root))?.pid === process.pid ? root : undefined;
};

/** The temp directory the run root sits in. */
export const runRootParent = (): string | undefined => process.env[PARENT_KEY];
