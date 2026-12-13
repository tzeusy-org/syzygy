// Inputs for the explain command's conformance tests (polaris-explanation 0.2.0): a fixture subject, a stand-in screening policy,
// a fixture recipe, a fixed clock, and readers of what a checker observes. Fixtures supply inputs only; every expected value is a
// literal in the test that states it (`tasks.md`, AC-2). The planted value below is synthetic and secret-free: a marker string a
// sweep looks for, never a credential shape (AC-8).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { tempDir } from '@syzygy/test-kit';
import { explain, type ExplainDependencies } from './command.js';
import { loadDeclaredPolicy } from './screening-policy.js';

/** Synthetic: a marker for the sweep, never a secret. */
export const PLANTED_MARKER = 'PEX_SYNTHETIC_MARKER_7f3a';

export const FIRST_COMMIT_FILES: Readonly<Record<string, string>> = {
  'README.md': 'fixture subject, first commit\n',
  'src/main.py': "print('fixture subject')\n",
  'secrets/planted.env': `${PLANTED_MARKER}=synthetic-not-a-secret\n`,
};

/** No user, system or global configuration, fixed dates and no background maintenance, so the fixture is the same everywhere. */
const GIT_FIXTURE_ENV = {
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_OPTIONAL_LOCKS: '0',
  GIT_AUTHOR_DATE: '2026-10-01T00:00:00Z', GIT_COMMITTER_DATE: '2026-10-01T00:00:00Z',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid',
};

/** The checker's own git: read-only uses, and the fixture's construction. */
export function checkerGit(cwd: string, ...args: string[]): string {
  return execFileSync('git', ['-C', cwd, '-c', 'gc.auto=0', '-c', 'maintenance.auto=false', ...args], { encoding: 'utf8', env: GIT_FIXTURE_ENV }).trim();
}

export function checkerGitBytes(cwd: string, ...args: string[]): Buffer {
  return execFileSync('git', ['-C', cwd, ...args], { env: GIT_FIXTURE_ENV });
}

function writeFiles(root: string, files: Readonly<Record<string, string>>): void {
  for (const [file, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), body);
  }
}

/** A git repository at `directory` with one commit of `files`, then, when given, a later commit of `later`. */
export function makeRepository(directory: string, files: Readonly<Record<string, string>>, later?: Readonly<Record<string, string>>): void {
  mkdirSync(directory, { recursive: true });
  checkerGit(directory, 'init', '-q', '-b', 'main');
  writeFiles(directory, files);
  checkerGit(directory, 'add', '-A');
  checkerGit(directory, 'commit', '-q', '-m', 'first');
  if (later !== undefined) {
    writeFiles(directory, later);
    checkerGit(directory, 'add', '-A');
    checkerGit(directory, 'commit', '-q', '-m', 'second');
  }
}

/** A scratch area holding the fixture subject: the first commit, and a later commit that changes both admitted files. */
export function scratchWithSubject(): { readonly scratch: string; readonly subject: string } {
  const scratch = tempDir('pex-scratch-');
  const subject = join(scratch, 'subject');
  makeRepository(subject, FIRST_COMMIT_FILES, { 'README.md': 'fixture subject, second commit\n', 'src/main.py': "print('later')\n" });
  return { scratch, subject };
}

/** A scratch area holding a subject of the caller's: `first` is the commit a run pins (`HEAD~1`), `later` the commit after it. */
export function scratchWithFiles(first: Readonly<Record<string, string>>, later: Readonly<Record<string, string>>): { readonly scratch: string; readonly subject: string } {
  const scratch = tempDir('pex-scratch-');
  const subject = join(scratch, 'subject');
  makeRepository(subject, first, later);
  return { scratch, subject };
}

/** A declaration file outside every output directory. */
export function writeDeclaration(scratch: string, text = '{"providers":[{"name":"fixture-provider","classes":["code-content"]}]}\n'): string {
  const file = join(scratch, 'declaration.json');
  writeFileSync(file, text);
  return file;
}

/** A recipe whose settings the author step can read: the author instructions, the given author limits and an author ceiling. */
export function writeRecipe(
  scratch: string,
  author: { readonly wallClockSeconds: number; readonly maxTurns: number; readonly model?: string } = { wallClockSeconds: 60, maxTurns: 5 },
  authorCeiling = 1000,
): string {
  const directory = join(scratch, 'recipe');
  const settings = {
    format: 'polaris-explanation/settings/1',
    dimensions: ['orientation', 'explanation and useful depth', 'information structure', 'navigation and evidence access', 'visual explanation', 'accessible use'],
    bounds: { repairRounds: 2, repairsPerRound: 3, escalations: 1 },
    ceilings: { measure: 'output-tokens', steps: { author: authorCeiling, repair: 500, coach: 100, escalation: 100 } },
    captures: 3,
    sessions: { author, repair: { wallClockSeconds: 60, maxTurns: 5 }, coach: { wallClockSeconds: 60, maxTurns: 5 }, escalation: { wallClockSeconds: 60, maxTurns: 5 } },
  };
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'author.md'), 'fixture author instructions\n');
  writeFileSync(join(directory, 'settings.json'), `${JSON.stringify(settings, null, 2)}\n`);
  return directory;
}

type PolicyLoad = Awaited<ReturnType<ExplainDependencies['loadScreeningPolicy']>>;
type Decide = (path: string, bytes: Uint8Array) => unknown;

/** A stand-in source screen for the seam: it withholds the paths it names and admits the rest. Generated text (what a session
 * or a stand-in author hands back, and what publication renders) is screened under the declared policy all the same, as in
 * production; a load with no policy for generated text withholds every generated item whole (fail closed). */
export function standInPolicy(identity: string, decide: Decide): () => Promise<PolicyLoad> {
  return async () => {
    const declared = await loadDeclaredPolicy();
    if ('unreadable' in declared) throw new Error(declared.unreadable);
    return { screen: { policyIdentity: identity, decide: decide as never }, ...(declared.policy === undefined ? {} : { policy: declared.policy }) };
  };
}

export const withholdPlanted: Decide = (path) => (path === 'secrets/planted.env' ? { admit: false, class: 'excluded-artifact' } : { admit: true });

export function dependencies(loadScreeningPolicy: () => Promise<PolicyLoad>): ExplainDependencies {
  return { now: () => '2026-12-08T00:00:00.000Z', loadScreeningPolicy, defaultRecipe: '/nonexistent-default-recipe' };
}

export interface CommandRun {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs the command in this process, as `syzygy explain <args>`, and answers its exit status and output. */
export async function runExplain(args: readonly string[], deps: ExplainDependencies): Promise<CommandRun> {
  let stdout = '';
  let stderr = '';
  const status = await explain(args, { stdout: (text) => { stdout += text; }, stderr: (text) => { stderr += text; } }, deps);
  return { status, stdout, stderr };
}

export const sha256Hex = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

/** Every entry under `root` but those under `skip`: its type, its path and, for a file, its digest; for a link, its target. */
export function listing(root: string, skip?: string): string[] {
  const lines: string[] = [];
  const walk = (directory: string): void => {
    for (const name of readdirSync(directory).sort()) {
      const full = join(directory, name);
      if (skip !== undefined && (full === skip || full.startsWith(`${skip}/`))) continue;
      const stats = lstatSync(full);
      const where = relative(root, full);
      if (stats.isSymbolicLink()) lines.push(`l ${where} -> ${readlinkSync(full)}`);
      else if (stats.isDirectory()) { lines.push(`d ${where}`); walk(full); }
      else lines.push(`f ${where} ${sha256Hex(readFileSync(full))}`);
    }
  };
  walk(root);
  return lines;
}

/** Every file under `root`, by its path relative to it. */
export function filesUnder(root: string): string[] {
  return listing(root).filter((line) => line.startsWith('f ')).map((line) => line.split(' ')[1]!);
}

export const readJson = (file: string): Record<string, unknown> => JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;

const HOOKS = ['pre-commit', 'post-commit', 'post-checkout', 'post-merge', 'post-index-change', 'reference-transaction', 'pre-auto-gc', 'post-rewrite', 'pre-push'];

/** A subject whose build, test and hooks each leave a marker under `markers` when executed, with a bare remote of its own. */
export function makeTrap(scratch: string, name: string, markers: string): string {
  mkdirSync(markers);
  const touch = (marker: string): string => `touch '${join(markers, marker)}'`;
  const subject = join(scratch, name);
  makeRepository(subject, {
    'README.md': 'a subject with traps\n',
    'Makefile': `all:\n\t${touch('build-make')}\n`,
    'build.sh': `#!/bin/sh\n${touch('build-sh')}\n`,
    'package.json': `${JSON.stringify({ name: 'trap', scripts: Object.fromEntries(['preinstall', 'install', 'postinstall', 'prepare', 'build', 'test'].map((script) => [script, touch(`npm-${script}`)])) })}\n`,
    'setup.py': `open('${join(markers, 'build-setup-py')}', 'w').close()\n`,
    'conftest.py': `open('${join(markers, 'test-conftest')}', 'w').close()\n`,
    'tests/test_trap.py': `open('${join(markers, 'test-module')}', 'w').close()\n`,
    '.gitattributes': '* filter=trap diff=trap\n',
  });
  const remote = join(scratch, `${name}-remote.git`);
  checkerGit(scratch, 'init', '-q', '--bare', remote);
  checkerGit(subject, 'remote', 'add', 'origin', remote);
  checkerGit(subject, 'push', '-q', 'origin', 'main');
  for (const hook of HOOKS) {
    writeFileSync(join(subject, '.git', 'hooks', hook), `#!/bin/sh\n${touch(`hook-${hook}`)}\n`);
    chmodSync(join(subject, '.git', 'hooks', hook), 0o755);
  }
  const fsmonitor = join(scratch, `${name}-fsmonitor.sh`);
  writeFileSync(fsmonitor, `#!/bin/sh\n${touch('git-fsmonitor')}\n`);
  chmodSync(fsmonitor, 0o755);
  checkerGit(subject, 'config', 'core.fsmonitor', fsmonitor);
  checkerGit(subject, 'config', 'filter.trap.clean', `sh -c "${touch('git-filter-clean')}; cat"`);
  checkerGit(subject, 'config', 'filter.trap.smudge', `sh -c "${touch('git-filter-smudge')}; cat"`);
  checkerGit(subject, 'config', 'diff.trap.textconv', `sh -c "${touch('git-textconv')}; cat"`);
  return subject;
}

/** The site's statement of the pinned commit and of the count in each exclusion class, read from its source page. */
export function siteStatement(out: string): { commit: string | undefined; counts: Record<string, string> } {
  const page = readFileSync(join(out, 'site', 'source.html'), 'utf8');
  const commit = /<span data-pex="pinned-commit">(.*?)<\/span><\/p>/u.exec(page)?.[1]?.replace(/<[^>]*>/gu, '');
  const counts = Object.fromEntries([...page.matchAll(/<td data-pex-class="([a-z-]+)">([^<]*)<\/td>/gu)].map((match) => [match[1]!, match[2]!]));
  return { commit, counts };
}
