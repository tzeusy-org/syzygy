// Reading the subject at its pin (PEX-REQ-001): the revision resolved in the operator's clone to exactly one commit, and that
// commit's tree and blobs read from the object database. The working tree and the index are never read, so uncommitted changes
// cannot enter a run, and no command here refreshes an index, runs a filter or a hook, or writes into the clone (PEX-REQ-005).
// Every call runs with an environment of `PATH` alone plus the variables set here: no inherited `GIT_*` variable, no `HOME` or
// `XDG_CONFIG_HOME`, and neither the system nor the global git configuration read (`GIT_CONFIG_NOSYSTEM`, `GIT_CONFIG_GLOBAL`), so
// the operator's own git settings cannot change what is read; and with no lazy fetch from a promisor remote, every transport
// refused, replace refs ignored and fsmonitor off, so the command fetches nothing and reads the commit's own objects. A clone
// git would trust only through the operator's `safe.directory` is then refused, and the run stops blocked: that is fail-closed.
// git looks for the repository at the named path and never above it (`GIT_CEILING_DIRECTORIES` is the path's real parent), so a
// directory that is not itself a clone, inside another repository's working tree, is no subject: the run stops blocked rather
// than pinning the enclosing repository (syzygy-x0j4.21). git splits that variable at `:`, so a parent whose path holds one is no
// ceiling: the repository git found is therefore also checked to be the named path itself, its working tree's top or, bare, its git
// directory (the #1235 review N1).
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { lstat, readFile, readdir } from 'node:fs/promises';
import * as path from 'node:path';
import { decodeUtf8 } from '@syzygy/support';
import type { SourceFile } from '@syzygy/polaris-explanation';

const COMMIT_ID = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;

interface GitResult {
  readonly code: number | null;
  readonly stdout: Buffer;
  readonly stderr: string;
}

/** The directory git may not look above for the repository: the clone's real parent, or its parent as given when the path does
 * not resolve (git then finds no repository there either). */
function ceilingOf(clone: string): string {
  try {
    return path.dirname(realpathSync(clone));
  } catch {
    return path.dirname(path.resolve(clone));
  }
}

function gitEnvironment(clone: string): NodeJS.ProcessEnv {
  const inherited = process.env['PATH'];
  return {
    ...(inherited === undefined ? {} : { PATH: inherited }),
    LC_ALL: 'C',
    GIT_CEILING_DIRECTORIES: ceilingOf(clone),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_NO_LAZY_FETCH: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_NO_REPLACE_OBJECTS: '1',
  };
}

function runGit(clone: string, args: readonly string[], input?: string): Promise<GitResult> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['--no-replace-objects', '-c', 'core.fsmonitor=false', '-c', 'protocol.allow=never', '-C', clone, ...args], {
      env: gitEnvironment(clone),
      stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    const { stdout, stderr } = child;
    if (stdout === null || stderr === null) {
      child.kill('SIGKILL');
      reject(new Error('git was started without its output pipes'));
      return;
    }
    stdout.on('data', (chunk: Buffer) => { out.push(chunk); });
    stderr.on('data', (chunk: Buffer) => { err.push(chunk); });
    child.once('error', reject);
    child.once('close', (code) => resolve({ code, stdout: Buffer.concat(out), stderr: Buffer.concat(err).toString('utf8').trim() }));
    if (child.stdin !== null) {
      // git may exit before it reads all of its input; its exit status, not the pipe, says whether it answered.
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
  });
}

/** A fault's `reason` is recorded and may be published on the site, so it names neither the clone's path nor anything git
 * printed (which can carry that path); `detail` is git's own message, for the operator's terminal alone. */
export interface GitFault {
  readonly fault: string;
  readonly detail?: string;
}

export type Resolution = { readonly commit: string } | GitFault;

/** The real path of what `rev-parse` prints for `option`, or what git said when it prints none. */
async function gitPath(clone: string, option: string): Promise<{ readonly path?: string; readonly said: string }> {
  const result = await runGit(clone, ['rev-parse', option]);
  const printed = result.stdout.toString('utf8').replace(/\n$/u, '');
  if (result.code !== 0 || printed === '') return { said: result.stderr };
  try {
    return { path: realpathSync(printed), said: result.stderr };
  } catch {
    return { said: result.stderr };
  }
}

/** Undefined when the repository git finds at `clone` is `clone` itself (its working tree's top, or its git directory); else
 * what git said, for the operator's terminal alone. */
async function notTheClone(clone: string): Promise<{ readonly said: string } | undefined> {
  let named: string;
  try {
    named = realpathSync(clone);
  } catch (cause) {
    return { said: `${clone}: ${(cause as NodeJS.ErrnoException).code ?? 'unreadable'}` };
  }
  const top = await gitPath(clone, '--show-toplevel');
  if (top.path === named) return undefined;
  const directory = await gitPath(clone, '--absolute-git-dir');
  if (directory.path === named) return undefined;
  return { said: [top.said, directory.said].filter((said) => said !== '').join('') || `the repository git finds is not ${clone} itself` };
}

/** The one commit `revision` names in the clone, or why it names none. */
export async function resolvePin(clone: string, revision: string): Promise<Resolution> {
  if (revision === '' || revision.startsWith('-')) return { fault: `the revision ${JSON.stringify(revision)} is not a revision` };
  const other = await notTheClone(clone);
  if (other !== undefined) return { fault: 'the path named is not a clone: git finds no repository whose top is that path', detail: other.said };
  const result = await runGit(clone, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${revision}^{commit}`]);
  const commit = result.stdout.toString('utf8').trim();
  if (result.code !== 0 || !COMMIT_ID.test(commit)) {
    const fault = `the revision ${JSON.stringify(revision)} does not resolve to exactly one commit in the clone`;
    return result.stderr === '' ? { fault } : { fault, detail: result.stderr };
  }
  return { commit };
}

interface TreeEntry {
  readonly mode: string;
  readonly type: string;
  readonly oid: string;
  readonly pathBytes: Buffer;
}

function parseTree(listing: Buffer): TreeEntry[] {
  const entries: TreeEntry[] = [];
  let start = 0;
  while (start < listing.length) {
    const end = listing.indexOf(0, start);
    if (end < 0) throw new Error('git ls-tree output ends without a NUL');
    const record = listing.subarray(start, end);
    const tab = record.indexOf(9);
    const [mode, type, oid] = record.subarray(0, tab).toString('utf8').split(' ');
    if (tab < 0 || mode === undefined || type === undefined || oid === undefined) throw new Error('git ls-tree printed an entry it does not document');
    entries.push({ mode, type, oid, pathBytes: Buffer.from(record.subarray(tab + 1)) });
    start = end + 1;
  }
  return entries;
}

function parseBatch(output: Buffer): Map<string, Buffer> {
  const objects = new Map<string, Buffer>();
  let start = 0;
  while (start < output.length) {
    const newline = output.indexOf(10, start);
    if (newline < 0) throw new Error('git cat-file output ends inside a header');
    const [oid, type, size] = output.subarray(start, newline).toString('utf8').split(' ');
    if (oid === undefined || type !== 'blob' || size === undefined) throw new Error(`git cat-file did not print a blob for ${oid ?? 'an object'}`);
    const bodyStart = newline + 1;
    const bodyEnd = bodyStart + Number(size);
    objects.set(oid, Buffer.from(output.subarray(bodyStart, bodyEnd)));
    start = bodyEnd + 1;
  }
  return objects;
}

/** A path's bytes as text, or, when they are not UTF-8, a spelling that escapes each byte outside printable ASCII. */
function pathText(bytes: Buffer): { readonly path: string; readonly pathIsUtf8: boolean } {
  const decoded = decodeUtf8(bytes);
  if (decoded !== undefined) return { path: decoded, pathIsUtf8: true };
  let escaped = '';
  for (const byte of bytes) escaped += byte >= 0x20 && byte < 0x7f && byte !== 0x5c ? String.fromCharCode(byte) : `\\x${byte.toString(16).padStart(2, '0')}`;
  return { path: escaped, pathIsUtf8: false };
}

export type TreeReading = { readonly files: readonly SourceFile[] } | GitFault;

/** Every entry of the commit's tree, with its bytes read from the clone's objects. */
export async function readPinnedTree(clone: string, commit: string): Promise<TreeReading> {
  const listing = await runGit(clone, ['ls-tree', '-r', '-z', '--full-tree', commit]);
  if (listing.code !== 0) return { fault: `the tree of ${commit} cannot be read`, detail: listing.stderr };
  const entries = parseTree(listing.stdout);
  const blobs = [...new Set(entries.filter((entry) => entry.type === 'blob').map((entry) => entry.oid))];
  let objects = new Map<string, Buffer>();
  if (blobs.length > 0) {
    const batch = await runGit(clone, ['cat-file', '--batch'], `${blobs.join('\n')}\n`);
    if (batch.code !== 0) return { fault: `the blobs of ${commit} cannot be read`, detail: batch.stderr };
    objects = parseBatch(batch.stdout);
  }
  const files: SourceFile[] = [];
  for (const entry of entries) {
    const { path, pathIsUtf8 } = pathText(entry.pathBytes);
    if (entry.type === 'commit') {
      files.push({ path, pathIsUtf8, kind: 'submodule', bytes: Buffer.from(entry.oid, 'utf8') });
      continue;
    }
    const bytes = objects.get(entry.oid);
    if (entry.type !== 'blob' || bytes === undefined) return { fault: `the entry ${path} of ${commit} is not a readable blob` };
    files.push({ path, pathIsUtf8, kind: entry.mode === '120000' ? 'symlink' : 'file', bytes });
  }
  return { files };
}

/** What a check of the clone's working tree answers: its real path, when the tree is exactly the pinned commit's tracked files, or
 * why it is not. The reason names no path of the clone (it is recorded, and may be published): the operator finds the file with
 * `git status --ignored`. */
export type CloneView = { readonly view: string } | GitFault;

/** The digest git names a blob by: SHA-1 for a 40-digit object id, SHA-256 for a 64-digit one, over the blob's header and bytes. */
function blobId(bytes: Buffer, oid: string): string {
  return createHash(oid.length === 64 ? 'sha256' : 'sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

/**
 * Whether the clone's working tree may be given to an author attempt as PEX-REQ-003's author's view (polaris-explanation 0.2.10,
 * syzygy-x0j4.10), checked before and after each author attempt. It must be the clone itself with a working tree; its `HEAD` the
 * pin; its `.git` a directory (a worktree's `.git` file names a git directory outside the clone, which the view's empty file system
 * over `.git` would not cover); its pinned tree free of symbolic links (one would let the author read outside the subject, which
 * D11 does not cover); and a walk of the working tree, `.git` left out, must find exactly the pinned tree's files, each a regular
 * file whose bytes are its blob's, and nothing else: no untracked or ignored file, no changed or missing one, no symbolic link or
 * other entry, and a submodule's directory empty. The walk reads the files themselves, never git's index, so neither an index
 * flag (assume-unchanged, skip-worktree), a filter nor an fsmonitor can hide a change. Git only names the pin and lists its tree,
 * as `readPinnedTree` runs it; nothing in the clone is written or run (PEX-REQ-005).
 */
export async function viewOfClone(clone: string, commit: string): Promise<CloneView> {
  let top: string;
  try {
    top = realpathSync(clone);
  } catch {
    return { fault: 'the clone cannot be found' };
  }
  const other = await notTheClone(clone);
  if (other !== undefined) return { fault: 'the path named is not a clone: git finds no repository whose top is that path', detail: other.said };
  if ((await gitPath(clone, '--show-toplevel')).path !== top) return { fault: 'the clone has no working tree' };
  const head = await runGit(clone, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
  if (head.code !== 0 || head.stdout.toString('utf8').trim() !== commit) return { fault: "the clone's HEAD is not the pinned commit" };
  try {
    if (!(await lstat(path.join(top, '.git'))).isDirectory()) return { fault: "the clone's .git is not a directory" };
  } catch {
    return { fault: "the clone's .git is not a directory" };
  }
  const listing = await runGit(clone, ['ls-tree', '-r', '-z', '--full-tree', commit]);
  if (listing.code !== 0) return { fault: `the tree of ${commit} cannot be read`, detail: listing.stderr };
  const blobs = new Map<string, string>();
  const submodules = new Set<string>();
  for (const entry of parseTree(listing.stdout)) {
    if (entry.mode === '120000') return { fault: 'the pinned tree holds a symbolic link' };
    // Every name is kept as its bytes, read one byte to a character, so a name that is not UTF-8 is compared exactly.
    const key = entry.pathBytes.toString('latin1');
    if (entry.type === 'commit') submodules.add(key);
    else if (entry.type === 'blob') blobs.set(key, entry.oid);
    else return { fault: `the tree of ${commit} holds an entry that is neither a file nor a submodule` };
  }
  const seen = new Set<string>();
  const walk = async (relative: Buffer | undefined): Promise<string | undefined> => {
    const at = relative === undefined ? Buffer.from(top) : Buffer.concat([Buffer.from(`${top}/`), relative]);
    for (const name of await readdir(at, { encoding: 'buffer' })) {
      if (relative === undefined && name.toString('latin1') === '.git') continue;
      const entry = relative === undefined ? name : Buffer.concat([relative, Buffer.from('/'), name]);
      const key = entry.toString('latin1');
      const full = Buffer.concat([at, Buffer.from('/'), name]);
      const stats = await lstat(full);
      if (stats.isDirectory()) {
        if (submodules.has(key)) {
          if ((await readdir(full)).length > 0) return "a submodule's directory in the working tree is not empty";
          continue;
        }
        const found = await walk(entry);
        if (found !== undefined) return found;
      } else if (stats.isFile()) {
        const oid = blobs.get(key);
        if (oid === undefined) return 'the working tree holds a file the pinned commit does not track (untracked or ignored)';
        if (blobId(await readFile(full), oid) !== oid) return 'a tracked file in the working tree differs from its blob at the pinned commit';
        seen.add(key);
      } else {
        return 'the working tree holds a symbolic link or another entry that is neither a file nor a directory';
      }
    }
    return undefined;
  };
  let found: string | undefined;
  try {
    found = await walk(undefined);
  } catch (cause) {
    return { fault: `the working tree could not be read whole (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})` };
  }
  if (found !== undefined) return { fault: found };
  if (seen.size !== blobs.size) return { fault: 'a tracked file of the pinned commit is missing from the working tree' };
  return { view: top };
}
