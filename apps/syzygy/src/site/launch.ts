// `syzygy site launch`: pin a project at one revision (or explicit plain folder),
// verify output-directory safety, write capture.json and shared assets/ shell files.
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resolvePathIntent } from '../path-intent.js';
import {
  SITE_CONTRACT_VERSION,
  isWithinPath,
  validateCaptureRecord,
  writeFileAtomic,
  writeJsonAtomic,
  type CaptureRecord,
} from './contract.js';
import { SITE_STYLE_CSS, renderShellTemplate } from './shell.js';

export interface LaunchOptions {
  readonly project: string;
  readonly out: string;
  readonly tool?: string;
  readonly provider?: string;
  readonly allowBehind?: boolean;
  readonly allowFolder?: boolean;
  readonly noRemote?: boolean;
  readonly now?: () => string;
}

export type LaunchResult =
  | {
      readonly ok: true;
      readonly capture: CaptureRecord;
      readonly outDir: string;
      readonly filesWritten: readonly string[];
    }
  | {
      readonly ok: false;
      readonly exitCode: 2;
      readonly code:
        | 'invalid-project-path'
        | 'invalid-out-path'
        | 'out-inside-project'
        | 'out-contains-project'
        | 'out-inside-git-repo'
        | 'out-not-compatible'
        | 'folder-requires-consent'
        | 'behind-remote'
        | 'git-error';
      readonly message: string;
      readonly behindRemote?: number;
    };

const COMMIT_HEX = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;
const GIT_BASE_ARGS = ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null'] as const;

type Probe = 'absent' | 'directory' | 'file' | 'other' | { readonly unreadable: string };

function probe(target: string): Probe {
  try {
    const stats = fs.lstatSync(target);
    return stats.isDirectory() ? 'directory' : stats.isFile() ? 'file' : 'other';
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code ?? 'unknown-error';
    return code === 'ENOENT' || code === 'ENOTDIR' ? 'absent' : { unreadable: `${target} (${code})` };
  }
}

function isBareGitDirectory(directory: string): boolean | { readonly unreadable: string } {
  const head = probe(path.join(directory, 'HEAD'));
  if (typeof head === 'object') return head;
  if (head !== 'file') return false;
  const objects = probe(path.join(directory, 'objects'));
  const refs = probe(path.join(directory, 'refs'));
  const commondir = probe(path.join(directory, 'commondir'));
  for (const item of [objects, refs, commondir]) {
    if (typeof item === 'object') return item;
  }
  return (objects === 'directory' && refs === 'directory') || commondir === 'file';
}

function findEnclosingGitRepo(realPath: string): string | undefined | { readonly unreadable: string } {
  let current = realPath;
  for (;;) {
    const here = probe(current);
    if (typeof here === 'object') return here;
    if (here === 'directory') {
      const dotGit = probe(path.join(current, '.git'));
      if (typeof dotGit === 'object') return dotGit;
      if (dotGit !== 'absent') return current;
      const bare = isBareGitDirectory(current);
      if (typeof bare === 'object') return bare;
      if (bare) return current;
    }
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

interface CommandOutput {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

const STRIPPED_GIT_ENV_KEYS = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
] as const;

function cleanChildEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of STRIPPED_GIT_ENV_KEYS) {
    delete env[key];
  }
  env['LC_ALL'] = 'C';
  env['GIT_TERMINAL_PROMPT'] = '0';
  env['GIT_OPTIONAL_LOCKS'] = '0';
  env['GIT_NO_LAZY_FETCH'] = '1';
  env['GIT_NO_REPLACE_OBJECTS'] = '1';
  return env;
}

function runAsyncCommand(
  command: string,
  args: readonly string[],
  cwd: string,
  timeoutMs = 15_000,
): Promise<CommandOutput> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: cleanChildEnv(),
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        resolve({ code: null, stdout: Buffer.concat(out).toString('utf8'), stderr: 'command timed out' });
      }
    }, timeoutMs);
    child.stdout?.on('data', (chunk: Buffer) => { out.push(chunk); });
    child.stderr?.on('data', (chunk: Buffer) => { err.push(chunk); });
    child.once('error', (error) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ code: null, stdout: '', stderr: error.message });
      }
    });
    child.once('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({
          code,
          stdout: Buffer.concat(out).toString('utf8'),
          stderr: Buffer.concat(err).toString('utf8').trim(),
        });
      }
    });
  });
}

function runGit(cwd: string, args: readonly string[], timeoutMs = 15_000): Promise<CommandOutput> {
  return runAsyncCommand('git', [...GIT_BASE_ARGS, ...args], cwd, timeoutMs);
}

function parseGitHubRepo(remoteUrl: string): { readonly owner: string; readonly repo: string } | null {
  const trimmed = remoteUrl.trim();
  const match = /(?:^https?:\/\/github\.com\/|^ssh:\/\/git@github\.com\/|^git@github\.com:)([^/\s]+)\/([^/\s]+?)(?:\.git)?$/u.exec(trimmed);
  if (match === null) return null;
  const owner = match[1]!;
  const repo = match[2]!;
  if (!/^[\w.-]+$/u.test(owner) || !/^[\w.-]+$/u.test(repo)) return null;
  return { owner, repo };
}

async function computeBehindRemote(
  repoRoot: string,
  headSha: string,
  noRemote: boolean,
): Promise<number | 'unknown'> {
  if (noRemote) return 'unknown';
  const lsRemote = await runGit(repoRoot, ['ls-remote', '--symref', 'origin', 'HEAD']);
  if (lsRemote.code !== 0) return 'unknown';
  let remoteSha: string | null = null;
  for (const line of lsRemote.stdout.split('\n')) {
    const match = /^([0-9a-f]{40}(?:[0-9a-f]{24})?)\tHEAD$/u.exec(line.trim());
    if (match !== null) {
      remoteSha = match[1]!;
      break;
    }
  }
  if (remoteSha === null) return 'unknown';
  if (remoteSha === headSha) return 0;

  // Prefer local ancestry count when the remote commit is already in the local object store.
  const hasLocal = await runGit(repoRoot, ['cat-file', '-e', `${remoteSha}^{commit}`]);
  if (hasLocal.code === 0) {
    const revList = await runGit(repoRoot, ['rev-list', '--count', `${headSha}..${remoteSha}`]);
    if (revList.code === 0 && /^[0-9]+$/u.test(revList.stdout.trim())) {
      return Number.parseInt(revList.stdout.trim(), 10);
    }
  }

  // Fallback to GitHub compare API via `gh` when origin is GitHub and `gh` is available.
  const remoteUrl = await runGit(repoRoot, ['remote', 'get-url', 'origin']);
  if (remoteUrl.code !== 0) return 'unknown';
  const ghRepo = parseGitHubRepo(remoteUrl.stdout);
  if (ghRepo === null) return 'unknown';
  const compare = await runAsyncCommand(
    'gh',
    ['api', `repos/${ghRepo.owner}/${ghRepo.repo}/compare/${headSha}...${remoteSha}`, '--jq', '.ahead_by'],
    repoRoot,
  );
  if (compare.code === 0 && /^[0-9]+$/u.test(compare.stdout.trim())) {
    return Number.parseInt(compare.stdout.trim(), 10);
  }
  return 'unknown';
}

function checkExistingOutputDir(outReal: string, canonicalProjectPath: string): LaunchResult | null {
  const here = probe(outReal);
  if (typeof here === 'object') {
    return { ok: false, exitCode: 2, code: 'invalid-out-path', message: `Output path cannot be inspected: ${here.unreadable}` };
  }
  if (here === 'absent') return null;
  if (here !== 'directory') {
    return { ok: false, exitCode: 2, code: 'invalid-out-path', message: `Output path ${outReal} exists and is not a directory` };
  }
  let entries: string[];
  try {
    entries = fs.readdirSync(outReal);
  } catch (cause) {
    return {
      ok: false,
      exitCode: 2,
      code: 'invalid-out-path',
      message: `Output directory ${outReal} cannot be listed (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})`,
    };
  }
  if (entries.length === 0) return null;

  const captureFile = path.join(outReal, 'data', 'capture.json');
  let rawText: string;
  try {
    rawText = fs.readFileSync(captureFile, 'utf8');
  } catch {
    return {
      ok: false,
      exitCode: 2,
      code: 'out-not-compatible',
      message: `Output directory ${outReal} is non-empty and has no readable data/capture.json for this project`,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      exitCode: 2,
      code: 'out-not-compatible',
      message: `Output directory ${outReal} holds an unreadable data/capture.json`,
    };
  }
  const validated = validateCaptureRecord(parsed);
  if (!validated.ok) {
    return {
      ok: false,
      exitCode: 2,
      code: 'out-not-compatible',
      message: `Output directory ${outReal} holds an invalid data/capture.json: ${validated.errors.join('; ')}`,
    };
  }
  const existingIntent = resolvePathIntent(path.resolve(validated.value.project.path));
  const existingReal = existingIntent.resolved ? existingIntent.realPath : validated.value.project.path;
  if (existingReal !== canonicalProjectPath) {
    return {
      ok: false,
      exitCode: 2,
      code: 'out-not-compatible',
      message: `Output directory ${outReal} holds a Syzygy site for a different project (${existingReal})`,
    };
  }
  return null;
}

/** Pin a project (Git repository or explicit plain folder) and materialize `capture.json` and `assets/`. */
export async function launchSite(options: LaunchOptions): Promise<LaunchResult> {
  const projectIntent = resolvePathIntent(path.resolve(options.project));
  if (!projectIntent.resolved) {
    return {
      ok: false,
      exitCode: 2,
      code: 'invalid-project-path',
      message: `Project path cannot be resolved (${projectIntent.reason}): ${projectIntent.detail}`,
    };
  }
  const projectProbe = probe(projectIntent.realPath);
  if (typeof projectProbe === 'object') {
    return { ok: false, exitCode: 2, code: 'invalid-project-path', message: `Project path unreadable: ${projectProbe.unreadable}` };
  }
  if (projectProbe !== 'directory') {
    return { ok: false, exitCode: 2, code: 'invalid-project-path', message: `Project path ${projectIntent.realPath} is not an existing directory` };
  }
  const projectReal = projectIntent.realPath;

  const outIntent = resolvePathIntent(path.resolve(options.out));
  if (!outIntent.resolved) {
    return {
      ok: false,
      exitCode: 2,
      code: 'invalid-out-path',
      message: `Output path cannot be resolved (${outIntent.reason}): ${outIntent.detail}`,
    };
  }
  const outReal = outIntent.realPath;

  if (isWithinPath(projectReal, outReal)) {
    return {
      ok: false,
      exitCode: 2,
      code: 'out-inside-project',
      message: `Output directory ${outReal} lies inside project ${projectReal}; choose a directory outside the project`,
    };
  }
  if (isWithinPath(outReal, projectReal)) {
    return {
      ok: false,
      exitCode: 2,
      code: 'out-contains-project',
      message: `Output directory ${outReal} contains project ${projectReal}; choose a directory outside the project hierarchy`,
    };
  }

  const enclosing = findEnclosingGitRepo(outReal);
  if (typeof enclosing === 'object') {
    return { ok: false, exitCode: 2, code: 'invalid-out-path', message: `Output path cannot be inspected: ${enclosing.unreadable}` };
  }
  if (enclosing !== undefined) {
    return {
      ok: false,
      exitCode: 2,
      code: 'out-inside-git-repo',
      message: `Output directory ${outReal} lies inside Git repository ${enclosing}; choose a directory outside every repository`,
    };
  }

  // Detect Git repository (refusing bare repositories instead of classifying them as plain folders).
  const bareRes = await runGit(projectReal, ['rev-parse', '--is-bare-repository']);
  if (bareRes.code === 0 && bareRes.stdout.trim() === 'true') {
    return {
      ok: false,
      exitCode: 2,
      code: 'git-error',
      message: `Project ${projectReal} is a bare Git repository without a working tree; launch requires a checked-out working tree`,
    };
  }

  const topRes = await runGit(projectReal, ['rev-parse', '--show-toplevel']);
  let kind: 'git' | 'folder';
  let canonicalProjectPath = projectReal;
  let revision: string | null = null;
  let uncommitted: number | null = null;
  let behindRemote: number | 'unknown' | null = null;

  if (topRes.code === 0 && topRes.stdout.trim().length > 0) {
    kind = 'git';
    const topIntent = resolvePathIntent(path.resolve(topRes.stdout.trim()));
    if (!topIntent.resolved) {
      return {
        ok: false,
        exitCode: 2,
        code: 'git-error',
        message: `Git repository root cannot be resolved (${topIntent.reason}): ${topIntent.detail}`,
      };
    }
    canonicalProjectPath = topIntent.realPath;
    if (isWithinPath(canonicalProjectPath, outReal)) {
      return {
        ok: false,
        exitCode: 2,
        code: 'out-inside-project',
        message: `Output directory ${outReal} lies inside Git project ${canonicalProjectPath}; choose a directory outside the project`,
      };
    }
    if (isWithinPath(outReal, canonicalProjectPath)) {
      return {
        ok: false,
        exitCode: 2,
        code: 'out-contains-project',
        message: `Output directory ${outReal} contains Git project ${canonicalProjectPath}; choose a directory outside the project hierarchy`,
      };
    }
    const existingErr = checkExistingOutputDir(outReal, canonicalProjectPath);
    if (existingErr !== null) return existingErr;

    const headRes = await runGit(canonicalProjectPath, ['rev-parse', '--verify', 'HEAD^{commit}']);
    const headSha = headRes.stdout.trim();
    if (headRes.code !== 0 || !COMMIT_HEX.test(headSha)) {
      return {
        ok: false,
        exitCode: 2,
        code: 'git-error',
        message: `Git repository ${canonicalProjectPath} has no resolvable HEAD commit${headRes.stderr ? `: ${headRes.stderr}` : ''}`,
      };
    }
    revision = headSha;

    const statusRes = await runGit(canonicalProjectPath, ['status', '--porcelain=v1', '-uall']);
    if (statusRes.code !== 0) {
      return {
        ok: false,
        exitCode: 2,
        code: 'git-error',
        message: `Could not inspect working tree status: ${statusRes.stderr || 'git status failed'}`,
      };
    }
    uncommitted = statusRes.stdout.split('\n').filter((line) => line.length > 0).length;

    behindRemote = await computeBehindRemote(canonicalProjectPath, headSha, Boolean(options.noRemote));
    if (typeof behindRemote === 'number' && behindRemote > 0 && !options.allowBehind) {
      const noun = behindRemote === 1 ? 'commit' : 'commits';
      return {
        ok: false,
        exitCode: 2,
        code: 'behind-remote',
        behindRemote,
        message: `Pinned HEAD is ${behindRemote} ${noun} behind the remote default branch. Ask the user whether to update the checkout or rerun with --allow-behind.`,
      };
    }
  } else {
    kind = 'folder';
    const existingErr = checkExistingOutputDir(outReal, canonicalProjectPath);
    if (existingErr !== null) return existingErr;
    if (!options.allowFolder) {
      return {
        ok: false,
        exitCode: 2,
        code: 'folder-requires-consent',
        message: `Project ${canonicalProjectPath} is a plain folder without Git version control. Ask the user before reading it unscreened, then rerun with --allow-folder.`,
      };
    }
  }

  const capture: CaptureRecord = {
    contract: SITE_CONTRACT_VERSION,
    project: {
      name: path.basename(canonicalProjectPath),
      path: canonicalProjectPath,
      kind,
    },
    revision,
    uncommitted,
    behindRemote,
    capturedAt: (options.now ?? (() => new Date().toISOString()))(),
    madeBy: {
      tool: options.tool?.trim() || 'syzygy',
      provider: options.provider?.trim() || 'unknown',
    },
  };

  writeJsonAtomic(path.join(outReal, 'data', 'capture.json'), capture);
  writeFileAtomic(path.join(outReal, 'assets', 'style.css'), SITE_STYLE_CSS);
  writeFileAtomic(path.join(outReal, 'assets', 'shell.html'), renderShellTemplate(capture));

  return {
    ok: true,
    capture,
    outDir: outReal,
    filesWritten: ['data/capture.json', 'assets/style.css', 'assets/shell.html'],
  };
}
