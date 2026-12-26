#!/usr/bin/env node
/**
 * Orrery One-Shot & Per-Codebase Live-Service CLI (`REQ-orrery-map-surface-016`):
 *   - `orrery <repoPath>` / `orrery open <repoPath> [--out <dir>] [--home <dir>] [--slug <slug>] [--port <port>] [--bind loopback|tailnet] [--dev-no-auth] [--classifier <path>] [--max-commits <N>] [--no-timelapse] [--no-serve]`
 *   - `orrery init <repoPath> [--out <dir>] [--home <dir>] [--slug <slug>] [--port <port>] [--classifier <path>] [--hostname <host>] [--max-commits <N>] [--no-timelapse] [--force]`
 *   - `orrery refresh <instanceDir|repoPath> [--home <dir>] [--notify-url <url>] [--token-file <path>] [--max-commits <N>] [--force]`
 *   - `orrery serve <instanceDir|repoPath> [--home <dir>] [--port <port>] [--bind <loopback|tailnet|ip>] [--dev-no-auth]`
 *   - `orrery pr <instanceDir|repoPath> --base <ref> --head <ref> [--lcov <path>] [--title <title>] [--number <n>] [--url <url>] [--notify-url <url>] [--token-file <path>] [--out <path>]`
 *   - `orrery list [--home <dir>]`
 *   - `orrery status <instanceDir|repoPath> [--home <dir>]`
 *
 * Strictly obeys:
 *   - SEC-3: zero execution of observed repository code/hooks/tests
 *   - SEC-4: zero writes inside the target repository (realpath + dangling-symlink containment check)
 *   - SEC-5: fail-closed screening on snapshots, timelapse, classifiers, refinement prompts, and credential-free .mcp.json
 *   - SEC-1 / D19: strict authenticated loopback default; explicit opt-in dev mode; non-deployed Envoy+Authentik template
 */
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyDeterministicClassifier,
  bootstrapDeterministicClassifier,
  buildClassifierRefinementPrompt,
  buildInstanceMcpConfig,
  buildK3sEnvoyAuthentikManifest,
  compilePullRequestDiff,
  DEFAULT_MIN_CLASSIFICATION_BAR,
  deriveInstanceSlug,
  INSTANCE_MANIFEST_SCHEMA,
  isTailnetHostname,
  projectCity,
  resolveDefaultOrreryHome,
  resolveManagedInstanceLocation,
  validateDomainClassifierSpec,
} from '../../packages/orrery-core/dist/index.js';
import { closeOnSignal, CREDENTIAL_FILE_NAME } from '../../packages/http-host/dist/index.js';
import { createConsolidatedOrreryDaemon } from '../syzygy/dist/orrery/surface.js';
import { observeGitPullRequest } from '../syzygy/dist/orrery/pr-observer.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OBSERVE_SCRIPT = resolve(__dirname, 'observe.mjs');
const OBSERVE_TIMELAPSE_SCRIPT = resolve(__dirname, 'observe-timelapse.mjs');
const MCP_SERVER_SCRIPT = resolve(__dirname, 'mcp-server.mjs');

const KNOWN_SUBCOMMANDS = new Set(['open', 'init', 'refresh', 'serve', 'pr', 'list', 'status', 'help']);

const ISOLATED_GIT_ARGS = [
  '-c', 'core.fsmonitor=false',
  '-c', 'core.hooksPath=/dev/null',
  '-c', 'protocol.file.allow=never',
  '--no-optional-locks',
  '--no-replace-objects',
];

const SANITIZED_ENV = {
  PATH: process.env.PATH || '/usr/bin:/bin',
  HOME: '/nonexistent',
  LANG: 'C.UTF-8',
  LC_ALL: 'C.UTF-8',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_TERMINAL_PROMPT: '0',
};

function writeFileAtomic(targetPath, content) {
  mkdirSync(dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}`;
  writeFileSync(tmpPath, content, 'utf8');
  renameSync(tmpPath, targetPath);
}

function resolveExistingAncestorRealpath(targetPath) {
  let cursor = resolve(targetPath);
  const trail = [];
  for (let depth = 0; depth < 64; depth += 1) {
    let st = null;
    try {
      st = lstatSync(cursor);
    } catch {
      st = null;
    }
    if (st && st.isSymbolicLink()) {
      // Follow dangling/chained symlinks fail-closed using realpathSync(dirname) so relative symlinks
      // inside symlinked parent directories resolve identically to the OS kernel (SEC-4)!
      const linkTarget = readlinkSync(cursor);
      cursor = resolve(realpathSync(dirname(cursor)), linkTarget);
      continue;
    }
    if (st) break;
    const parent = dirname(cursor);
    if (parent === cursor) break;
    trail.unshift(relative(parent, cursor));
    cursor = parent;
  }
  const baseReal = existsSync(cursor) ? realpathSync(cursor) : cursor;
  return trail.length > 0 ? resolve(baseReal, ...trail) : baseReal;
}

function isPathInsideOrEqual(candidatePath, rootPath) {
  const rel = relative(rootPath, candidatePath);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function verifyGitRepoHead(repoPath) {
  const absRepo = resolve(repoPath);
  if (!existsSync(absRepo)) {
    return { ok: false, error: `Target repository path does not exist: ${absRepo}` };
  }
  const realRepo = realpathSync(absRepo);
  try {
    const isInside = execFileSync(
      'git',
      [...ISOLATED_GIT_ARGS, '-c', `safe.directory=${realRepo}`, '-C', realRepo, 'rev-parse', '--is-inside-work-tree'],
      { env: SANITIZED_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    ).trim();
    if (isInside !== 'true') {
      return { ok: false, error: `Path is not a git work tree: ${realRepo}` };
    }
    const showToplevel = execFileSync(
      'git',
      [...ISOLATED_GIT_ARGS, '-c', `safe.directory=${realRepo}`, '-C', realRepo, 'rev-parse', '--show-toplevel'],
      { env: SANITIZED_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    ).trim();
    const realToplevel = existsSync(showToplevel) ? realpathSync(showToplevel) : realRepo;
    const headFull = execFileSync(
      'git',
      [...ISOLATED_GIT_ARGS, '-c', `safe.directory=${realRepo}`, '-c', `safe.directory=${realToplevel}`, '-C', realRepo, 'rev-parse', '--verify', 'HEAD'],
      { env: SANITIZED_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    ).trim();
    if (!/^[0-9a-f]{40}$/u.test(headFull)) {
      return { ok: false, error: `Target repository has an unborn or invalid HEAD: ${realRepo}` };
    }
    return { ok: true, realRepo, realToplevel, headFull };
  } catch (err) {
    return {
      ok: false,
      error: `Target repository is unreadable, not a git repo, or has an unborn HEAD (${realRepo}): ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

const BOOLEAN_FLAGS = new Set([
  'force',
  'no-timelapse',
  'no-serve',
  'dev-no-auth',
  'help',
  'version',
  'json',
]);

const VALUE_FLAGS = new Set([
  'out',
  'home',
  'slug',
  'port',
  'classifier',
  'hostname',
  'name',
  'max-commits',
  'notify-url',
  'token-file',
  'bind',
  'base',
  'head',
  'lcov',
  'title',
  'number',
  'url',
]);

function parseFlags(args) {
  const positionals = [];
  const flags = new Map();
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token === '--') {
      positionals.push(...args.slice(i + 1));
      break;
    }
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq > 2) {
        const key = token.slice(2, eq);
        const val = token.slice(eq + 1);
        if (BOOLEAN_FLAGS.has(key)) {
          const norm = val.trim().toLowerCase();
          if (norm === 'true' || norm === '1') flags.set(key, true);
          else if (norm === 'false' || norm === '0') flags.set(key, false);
          else throw new Error(`Invalid boolean value for --${key}: "${val}" (expected true or false).`);
        } else if (VALUE_FLAGS.has(key)) {
          if (!val.trim()) throw new Error(`Flag --${key} requires a non-empty value.`);
          flags.set(key, val);
        } else {
          throw new Error(`Unknown CLI flag: --${key}`);
        }
      } else {
        const key = token.slice(2);
        if (BOOLEAN_FLAGS.has(key)) {
          flags.set(key, true);
        } else if (VALUE_FLAGS.has(key)) {
          const next = args[i + 1];
          if (next === undefined || next.startsWith('--')) {
            throw new Error(`Flag --${key} requires a value.`);
          }
          flags.set(key, next);
          i += 1;
        } else {
          throw new Error(`Unknown CLI flag: --${key}`);
        }
      }
    } else if (token === '-h') {
      flags.set('help', true);
    } else if (token === '-v') {
      flags.set('version', true);
    } else if (token.startsWith('-') && token.length > 1) {
      throw new Error(`Unknown CLI flag: ${token}`);
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function parseStrictPort(rawValue, label = '--port') {
  const s = String(rawValue ?? '').trim();
  if (!/^\d+$/u.test(s)) {
    throw new Error(`Invalid ${label} value: "${s}" (expected integer 0..65535).`);
  }
  const port = Number.parseInt(s, 10);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid ${label} value: ${port} (expected 0..65535).`);
  }
  return port;
}

function parseOptionalMaxCommits(flags) {
  if (!flags.has('max-commits')) return null;
  const raw = flags.get('max-commits');
  if (typeof raw !== 'string' || !/^[1-9]\d*$/u.test(raw.trim())) {
    throw new Error(`Invalid --max-commits value "${String(raw)}": must be a positive integer (>= 1).`);
  }
  const n = Number.parseInt(raw.trim(), 10);
  if (!Number.isSafeInteger(n) || n < 1) {
    throw new Error(`Invalid --max-commits value "${String(raw)}": must be a safe positive integer.`);
  }
  return n;
}

function resolveOrreryHomeDir(flags) {
  const explicit = flags.get('home');
  if (typeof explicit === 'string' && explicit.trim()) {
    return resolve(explicit.trim());
  }
  return resolve(resolveDefaultOrreryHome(process.env, homedir()));
}

function readTargetRepoAtInstanceDir(candidateDir) {
  const manifestPath = resolve(candidateDir, 'orrery.instance.json');
  if (!existsSync(manifestPath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, 'utf8'));
    return typeof parsed?.targetRepoPath === 'string' ? parsed.targetRepoPath : '';
  } catch {
    return '';
  }
}

/**
 * Accepts either an existing `<instanceDir>` (containing `orrery.instance.json`) OR a target git `<repoPath>`
 * whose managed instance lives under `orreryHome`.
 */
function resolveInstanceDirFromArg(rawArg, flags) {
  const absArg = resolve(rawArg);
  if (existsSync(resolve(absArg, 'orrery.instance.json'))) {
    return absArg;
  }
  const repoCheck = verifyGitRepoHead(absArg);
  if (repoCheck.ok) {
    const orreryHome = resolveOrreryHomeDir(flags);
    const loc = resolveManagedInstanceLocation({
      orreryHome,
      realToplevel: repoCheck.realToplevel,
      ...(typeof flags.get('slug') === 'string' ? { explicitSlug: flags.get('slug') } : {}),
      readTargetRepoPathAt: readTargetRepoAtInstanceDir,
    });
    if (loc.alreadyInitialized && existsSync(resolve(loc.instanceDir, 'orrery.instance.json'))) {
      return loc.instanceDir;
    }
  }
  return absArg;
}

function runNodeScriptJson(scriptPath, args) {
  const out = execFileSync(process.execPath, [scriptPath, ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(out.trim());
}

export async function runInit(args) {
  const { positionals, flags } = parseFlags(args);
  const rawRepoPath = positionals[0];
  const rawOutDir = flags.get('out');
  if (!rawRepoPath) {
    throw new Error(
      'Usage: orrery init <repoPath> [--out <instanceDir>] [--home <dir>] [--slug <slug>] [--port <port>] [--classifier <path>] [--hostname <host>] [--max-commits <N>] [--no-timelapse] [--force]',
    );
  }

  // Validate --max-commits and --port BEFORE creating directories or writing files (CC-SEC-4 / BF-7).
  const maxCommits = parseOptionalMaxCommits(flags);
  const port = flags.has('port') ? parseStrictPort(flags.get('port')) : 4173;

  const repoCheck = verifyGitRepoHead(rawRepoPath);
  if (!repoCheck.ok) {
    throw new Error(`orrery init failed closed (SEC-3/REQ-016): ${repoCheck.error}`);
  }
  const { realRepo, realToplevel, headFull } = repoCheck;
  const explicitSlug = typeof flags.get('slug') === 'string' ? flags.get('slug') : undefined;

  let derived;
  let instanceDir;
  let collisionDisambiguated = false;
  if (typeof rawOutDir === 'string' && rawOutDir.trim()) {
    derived = deriveInstanceSlug(explicitSlug || realToplevel);
    instanceDir = resolve(rawOutDir);
  } else {
    const orreryHome = resolveOrreryHomeDir(flags);
    const loc = resolveManagedInstanceLocation({
      orreryHome,
      realToplevel,
      ...(explicitSlug ? { explicitSlug } : {}),
      readTargetRepoPathAt: readTargetRepoAtInstanceDir,
    });
    derived = { projectSlug: loc.projectSlug, instanceName: loc.instanceName };
    instanceDir = resolve(loc.instanceDir);
    collisionDisambiguated = loc.collisionDisambiguated;
  }

  const resolvedInstanceDir = resolveExistingAncestorRealpath(instanceDir);

  // SEC-4 fail-closed containment check against BOTH repo path AND git worktree toplevel (catches subdirs + dangling symlinks)!
  if (isPathInsideOrEqual(resolvedInstanceDir, realRepo) || isPathInsideOrEqual(resolvedInstanceDir, realToplevel)) {
    throw new Error(
      `orrery init refused (SEC-4): instance directory (${resolvedInstanceDir}) resolves inside target git repository (${realToplevel}). Choose an output directory outside the target repository.`,
    );
  }

  const force = flags.get('force') === true;
  const classifierOutPath = resolve(instanceDir, 'classifier.json');
  if (existsSync(classifierOutPath) && !force) {
    throw new Error(
      `orrery init refused (CC-SEC-4): ${classifierOutPath} already exists. Pass --force to overwrite an existing classifier file.`,
    );
  }

  // Validate supplied --classifier BEFORE creating instanceDir or writing any files (BF-7: zero partial writes + SEC-5 check)!
  const suppliedClassifierPath = typeof flags.get('classifier') === 'string' ? resolve(flags.get('classifier')) : null;
  let validatedSuppliedClassifier = null;
  let validatedSuppliedWarnings = [];
  if (suppliedClassifierPath) {
    if (!existsSync(suppliedClassifierPath)) {
      throw new Error(`Supplied --classifier file does not exist: ${suppliedClassifierPath}`);
    }
    let rawSupplied;
    try {
      rawSupplied = JSON.parse(readFileSync(suppliedClassifierPath, 'utf8'));
    } catch {
      throw new Error(`Supplied --classifier file is not valid JSON: ${suppliedClassifierPath}`);
    }
    const checked = validateDomainClassifierSpec(rawSupplied);
    if (!checked.ok) {
      throw new Error(`Supplied --classifier failed RFC9-55/SEC-5 validation: ${checked.error}`);
    }
    validatedSuppliedClassifier = checked.spec;
    validatedSuppliedWarnings = [...checked.warnings];
  }

  const hostname =
    (typeof flags.get('hostname') === 'string' && flags.get('hostname').trim()) ||
    `${derived.instanceName}.tailnet.internal`;
  const projectName =
    (typeof flags.get('name') === 'string' && flags.get('name').trim()) ||
    derived.projectSlug
      .split('-')
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join(' ');

  const snapshotOutPath = resolve(instanceDir, 'snapshot.json');
  const timelapseOutPath = resolve(instanceDir, 'timelapse.json');
  const mcpOutPath = resolve(instanceDir, '.mcp.json');
  const k3sOutPath = resolve(instanceDir, 'k3s-envoy-authentik.yaml');
  const manifestOutPath = resolve(instanceDir, 'orrery.instance.json');
  const refinementOutPath = resolve(instanceDir, 'classifier-refinement-prompt.md');
  const stateDirPath = resolve(instanceDir, '.orrery-state');

  mkdirSync(instanceDir, { recursive: true });

  // 1. Read-only snapshot + full-resolution (or explicitly declared bounded) timelapse observation (SEC-3, zero execution).
  const tmpSnapPath = `${snapshotOutPath}.tmp.${process.pid}`;
  runNodeScriptJson(OBSERVE_SCRIPT, [realToplevel, tmpSnapPath, derived.projectSlug, projectName]);
  renameSync(tmpSnapPath, snapshotOutPath);

  const skipTimelapse = flags.get('no-timelapse') === true;
  let timelapseMeta = null;
  if (!skipTimelapse) {
    const tlArgs = [realToplevel, timelapseOutPath, derived.projectSlug, projectName];
    if (maxCommits !== null) {
      tlArgs.push('--max-commits', String(maxCommits));
    }
    timelapseMeta = runNodeScriptJson(OBSERVE_TIMELAPSE_SCRIPT, tlArgs);
  }

  // 2. Load screened snapshot and apply pre-validated --classifier or auto-bootstrap deterministic classifier scaffold.
  const rawSnapshot = JSON.parse(readFileSync(snapshotOutPath, 'utf8'));

  let classifierSpec;
  let coverage;
  let adoptionStatus = 'unadopted-scaffold';
  let refinementPrompt = null;
  let warnings = [];

  if (validatedSuppliedClassifier) {
    classifierSpec = validatedSuppliedClassifier;
    const applied = applyDeterministicClassifier(rawSnapshot, classifierSpec, {
      minBar: DEFAULT_MIN_CLASSIFICATION_BAR,
      enforceBar: false,
    });
    coverage = applied.coverage;
    warnings = [...validatedSuppliedWarnings, ...applied.warnings];
    adoptionStatus = classifierSpec.adoptionRef ? 'adopted' : 'unadopted-scaffold';
    if (!coverage.meetsBar) {
      refinementPrompt = buildClassifierRefinementPrompt(derived.projectSlug, coverage, 'classifier.json');
    }
  } else {
    const boot = bootstrapDeterministicClassifier(rawSnapshot, {
      projectSlug: derived.projectSlug,
      minBar: DEFAULT_MIN_CLASSIFICATION_BAR,
      classifierPath: 'classifier.json',
    });
    classifierSpec = boot.classifierSpec;
    coverage = boot.coverage;
    refinementPrompt = boot.refinementPrompt;
    warnings = [...boot.warnings];
    adoptionStatus = 'unadopted-scaffold';
    // Persist bootstrapped unadopted capabilities in snapshot so path-derived scaffold renders honestly.
    if (boot.capabilities.length > rawSnapshot.capabilities.length) {
      writeFileAtomic(
        snapshotOutPath,
        JSON.stringify({ ...rawSnapshot, capabilities: boot.capabilities }, null, 2),
      );
    }
  }

  writeFileAtomic(classifierOutPath, `${JSON.stringify(classifierSpec, null, 2)}\n`);
  if (refinementPrompt) {
    writeFileAtomic(refinementOutPath, refinementPrompt);
  }

  // 3. Emit credential-free .mcp.json bound to this instance (SEC-5 / RFC5-6; uses CREDENTIAL_FILE_NAME).
  const displayPort = port === 0 ? 4173 : port;
  const baseUrl = `http://127.0.0.1:${displayPort}`;
  const mcpConfig = buildInstanceMcpConfig({
    instanceName: derived.instanceName,
    baseUrl,
    mcpServerEntrypoint: MCP_SERVER_SCRIPT,
    credentialPathHint: resolve(stateDirPath, CREDENTIAL_FILE_NAME),
  });
  writeFileAtomic(mcpOutPath, `${JSON.stringify(mcpConfig, null, 2)}\n`);

  // 4. Emit declarative non-deployed k3s Envoy + Authentik template (D19 / VIS-4 Owner-Class 4).
  const k3sYaml = buildK3sEnvoyAuthentikManifest({
    instanceName: derived.instanceName,
    projectSlug: derived.projectSlug,
    hostname,
    port: displayPort,
  });
  writeFileAtomic(k3sOutPath, k3sYaml);

  // 5. Write orrery.instance.json atomically.
  const declaredCommitRange = timelapseMeta?.declaredCommitRange ?? null;
  const manifest = {
    schema: INSTANCE_MANIFEST_SCHEMA,
    slug: derived.projectSlug,
    instanceName: derived.instanceName,
    projectName,
    targetRepoPath: realToplevel,
    port,
    hostname,
    lastObservedCommit: headFull,
    observedAt: new Date().toISOString(),
    freshness: 'fresh',
    freshnessReason: null,
    ...(declaredCommitRange ? { declaredCommitRange } : {}),
    classifierAdoptionStatus: adoptionStatus,
    classifierPath: 'classifier.json',
    snapshotPath: 'snapshot.json',
    timelapsePath: skipTimelapse ? '' : 'timelapse.json',
    mcpConfigPath: '.mcp.json',
    k3sManifestPath: 'k3s-envoy-authentik.yaml',
    refinementPromptPath: refinementPrompt ? 'classifier-refinement-prompt.md' : null,
  };
  writeFileAtomic(manifestOutPath, `${JSON.stringify(manifest, null, 2)}\n`);

  return {
    ok: true,
    command: 'init',
    instanceDir,
    instanceName: manifest.instanceName,
    slug: manifest.slug,
    targetRepoPath: realToplevel,
    headCommit: headFull,
    collisionDisambiguated,
    classifierAdoptionStatus: adoptionStatus,
    coverage: {
      classifiedCodeFiles: coverage.classifiedCodeFiles,
      totalCodeFiles: coverage.totalCodeFiles,
      coveragePercent: Number((coverage.coverageRatio * 100).toFixed(1)),
      minBarPercent: Number((coverage.minBar * 100).toFixed(0)),
      meetsBar: coverage.meetsBar,
    },
    timelapseFrames: timelapseMeta?.frames ?? 0,
    declaredCommitRange,
    refinementPromptPath: refinementPrompt ? refinementOutPath : null,
    mcpConfigPath: mcpOutPath,
    k3sManifestPath: k3sOutPath,
    manifestPath: manifestOutPath,
    warnings,
  };
}

function isAllowedNotifyUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    if ((u.protocol === 'http:' || u.protocol === 'https:') && (host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]')) {
      return true;
    }
    if (u.protocol === 'https:' && isTailnetHostname(host)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function readListeningPortHint(instanceDir) {
  const portFile = resolve(instanceDir, '.orrery-state', 'listening.port');
  if (!existsSync(portFile)) return null;
  try {
    const raw = readFileSync(portFile, 'utf8').trim();
    if (/^[1-9]\d*$/u.test(raw)) {
      const p = Number.parseInt(raw, 10);
      if (p >= 1 && p <= 65535) return p;
    }
  } catch {
    // ignore
  }
  return null;
}

async function postAuthenticatedJson(url, tokenFile, payload, contextLabel = 'orrery refresh') {
  if (!isAllowedNotifyUrl(url)) {
    throw new Error(
      `${contextLabel} refused (SEC-1): --notify-url "${url}" is not loopback or https://*.ts.net; refusing to send Bearer credential.`,
    );
  }
  const token =
    (process.env.ORRERY_AUTH_TOKEN || '').trim() ||
    (existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : '');
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3000),
    });
    return {
      ok: res.ok,
      notifyStatus: res.ok ? 'notified' : res.status === 401 || res.status === 403 ? 'auth-refused' : 'notify-error',
      notifyHttpStatus: res.status,
    };
  } catch {
    return { ok: false, notifyStatus: 'server-offline', notifyHttpStatus: null };
  }
}

async function notifyRunningInstance(notifyUrl, tokenFile, payload) {
  const res = await postAuthenticatedJson(notifyUrl, tokenFile, payload, 'orrery refresh');
  return { notifyStatus: res.notifyStatus, notifyHttpStatus: res.notifyHttpStatus };
}

export async function runRefresh(args, internalOverrides = {}) {
  const { positionals, flags } = parseFlags(args);
  const rawArg = positionals[0];
  if (!rawArg) {
    throw new Error('Usage: orrery refresh <instanceDir|repoPath> [--home <dir>] [--notify-url <url>] [--token-file <path>] [--max-commits <N>] [--no-timelapse] [--force]');
  }
  const maxCommitsOverride = parseOptionalMaxCommits(flags);
  const forceReobserve = flags.get('force') === true;

  const instanceDir = resolveInstanceDirFromArg(rawArg, flags);
  const manifestPath = resolve(instanceDir, 'orrery.instance.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`No orrery.instance.json found at ${manifestPath}`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const snapshotOutPath = resolve(instanceDir, manifest.snapshotPath || 'snapshot.json');
  const wantTimelapse =
    flags.get('no-timelapse') !== true &&
    (Boolean(manifest.timelapsePath) || maxCommitsOverride !== null || internalOverrides.enableTimelapse === true);
  const effectiveTimelapseRel = wantTimelapse ? (manifest.timelapsePath || 'timelapse.json') : '';
  const timelapseOutPath = effectiveTimelapseRel ? resolve(instanceDir, effectiveTimelapseRel) : null;
  const timelapseNewlyEnabled = wantTimelapse && (!manifest.timelapsePath || !existsSync(timelapseOutPath));
  const classifierOutPath = resolve(instanceDir, manifest.classifierPath || 'classifier.json');

  const discoveredPort = manifest.port && manifest.port > 0 ? manifest.port : (readListeningPortHint(instanceDir) || 4173);
  const notifyUrl =
    (typeof flags.get('notify-url') === 'string' && flags.get('notify-url').trim()) ||
    `http://127.0.0.1:${discoveredPort}/api/instances/refresh-notify`;
  const tokenFile =
    (typeof flags.get('token-file') === 'string' && resolve(flags.get('token-file'))) ||
    resolve(instanceDir, '.orrery-state', CREDENTIAL_FILE_NAME);
  if (!isAllowedNotifyUrl(notifyUrl)) {
    throw new Error(
      `orrery refresh refused (SEC-1): --notify-url "${notifyUrl}" is not loopback or https://*.ts.net; refusing to send Bearer credential.`,
    );
  }

  const repoCheck = verifyGitRepoHead(manifest.targetRepoPath);
  if (!repoCheck.ok) {
    // Preserve last-good snapshot & timelapse atomically; mark freshness broken (RFC9-24 / REQ-016) & notify online server (D-3)!
    const brokenManifest = {
      ...manifest,
      freshness: 'broken',
      freshnessReason: `${repoCheck.error}. Recovery: restore read access to ${manifest.targetRepoPath} and re-run \`orrery refresh ${instanceDir}\`.`,
      observedAt: new Date().toISOString(),
    };
    writeFileAtomic(manifestPath, `${JSON.stringify(brokenManifest, null, 2)}\n`);
    const notifyOutcome = await notifyRunningInstance(notifyUrl, tokenFile, {
      instanceName: manifest.instanceName,
      freshness: 'broken',
    });
    return {
      ok: false,
      command: 'refresh',
      freshness: 'broken',
      lastGoodPreserved: true,
      error: brokenManifest.freshnessReason,
      manifestPath,
      ...notifyOutcome,
    };
  }

  const { realToplevel, headFull } = repoCheck;
  const effectiveMaxCommits =
    maxCommitsOverride !== null
      ? maxCommitsOverride
      : (manifest.declaredCommitRange?.maxCommits ?? null);
  const rangeChanged =
    maxCommitsOverride !== null && maxCommitsOverride !== (manifest.declaredCommitRange?.maxCommits ?? null);

  // Fast steady-state path: when HEAD is unchanged, snapshot exists, timelapse isn't newly enabled, and range didn't change, skip full re-observation!
  if (
    !forceReobserve &&
    !rangeChanged &&
    !timelapseNewlyEnabled &&
    manifest.lastObservedCommit === headFull &&
    manifest.freshness === 'fresh' &&
    existsSync(snapshotOutPath) &&
    (!timelapseOutPath || existsSync(timelapseOutPath))
  ) {
    let timelapseFrames = 0;
    let timelapseResult = null;
    if (timelapseOutPath && existsSync(timelapseOutPath)) {
      // Lightweight tag-check / no-op incremental check via observe-timelapse --existing
      const tlArgs = [realToplevel, timelapseOutPath, manifest.slug, manifest.projectName, '--existing', timelapseOutPath];
      if (effectiveMaxCommits !== null) tlArgs.push('--max-commits', String(effectiveMaxCommits));
      timelapseResult = runNodeScriptJson(OBSERVE_TIMELAPSE_SCRIPT, tlArgs);
      timelapseFrames = timelapseResult?.frames ?? 0;
    }
    let coverageSummary = null;
    if (existsSync(classifierOutPath)) {
      const snapNow = JSON.parse(readFileSync(snapshotOutPath, 'utf8'));
      const clsSpec = JSON.parse(readFileSync(classifierOutPath, 'utf8'));
      const applied = applyDeterministicClassifier(snapNow, clsSpec, {
        minBar: DEFAULT_MIN_CLASSIFICATION_BAR,
        enforceBar: false,
      });
      coverageSummary = {
        classifiedCodeFiles: applied.coverage.classifiedCodeFiles,
        totalCodeFiles: applied.coverage.totalCodeFiles,
        coveragePercent: Number((applied.coverage.coverageRatio * 100).toFixed(1)),
        meetsBar: applied.coverage.meetsBar,
      };
    }
    const { notifyStatus, notifyHttpStatus } = await notifyRunningInstance(notifyUrl, tokenFile, {
      instanceName: manifest.instanceName,
      headCommit: headFull,
    });
    return {
      ok: true,
      command: 'refresh',
      instanceName: manifest.instanceName,
      previousCommit: manifest.lastObservedCommit,
      headCommit: headFull,
      incremental: true,
      unchangedFastPath: true,
      newCommits: 0,
      divergenceRebuilt: false,
      timelapseFrames,
      declaredCommitRange: timelapseResult?.declaredCommitRange ?? manifest.declaredCommitRange ?? null,
      freshness: 'fresh',
      coverage: coverageSummary,
      notifyStatus,
      notifyHttpStatus,
    };
  }

  // Stage BOTH snapshot & timelapse into temp files before renaming either (BF-7 atomic refresh)!
  const tmpSnapPath = `${snapshotOutPath}.tmp.${process.pid}`;
  runNodeScriptJson(OBSERVE_SCRIPT, [realToplevel, tmpSnapPath, manifest.slug, manifest.projectName]);
  const freshRawSnap = JSON.parse(readFileSync(tmpSnapPath, 'utf8'));
  // Keep bootstrapped unadopted capabilities if classifier is still unadopted-scaffold.
  if (manifest.classifierAdoptionStatus === 'unadopted-scaffold' && existsSync(snapshotOutPath)) {
    try {
      const prevSnap = JSON.parse(readFileSync(snapshotOutPath, 'utf8'));
      const existingCapIds = new Set(freshRawSnap.capabilities.map((c) => c.id));
      const carried = (prevSnap.capabilities || []).filter(
        (c) => c.adoptionState === 'unadopted-draft' && !existingCapIds.has(c.id),
      );
      if (carried.length > 0) {
        writeFileSync(tmpSnapPath, JSON.stringify({ ...freshRawSnap, capabilities: [...freshRawSnap.capabilities, ...carried] }, null, 2), 'utf8');
      }
    } catch {
      // Fall back to freshly observed snapshot cleanly.
    }
  }

  let timelapseResult = null;
  const tmpTlPath = timelapseOutPath ? `${timelapseOutPath}.staged.${process.pid}` : null;
  if (timelapseOutPath && tmpTlPath) {
    const tlArgs = [realToplevel, tmpTlPath, manifest.slug, manifest.projectName];
    if (existsSync(timelapseOutPath) && !rangeChanged && !forceReobserve) {
      tlArgs.push('--existing', timelapseOutPath);
    }
    if (effectiveMaxCommits !== null) {
      tlArgs.push('--max-commits', String(effectiveMaxCommits));
    }
    timelapseResult = runNodeScriptJson(OBSERVE_TIMELAPSE_SCRIPT, tlArgs);
  }

  // Both observers succeeded — commit snapshot and timelapse together atomically!
  renameSync(tmpSnapPath, snapshotOutPath);
  if (timelapseOutPath && tmpTlPath && existsSync(tmpTlPath)) {
    renameSync(tmpTlPath, timelapseOutPath);
  }

  let coverageSummary = null;
  if (existsSync(classifierOutPath)) {
    const snapNow = JSON.parse(readFileSync(snapshotOutPath, 'utf8'));
    const clsSpec = JSON.parse(readFileSync(classifierOutPath, 'utf8'));
    const applied = applyDeterministicClassifier(snapNow, clsSpec, {
      minBar: DEFAULT_MIN_CLASSIFICATION_BAR,
      enforceBar: false,
    });
    coverageSummary = {
      classifiedCodeFiles: applied.coverage.classifiedCodeFiles,
      totalCodeFiles: applied.coverage.totalCodeFiles,
      coveragePercent: Number((applied.coverage.coverageRatio * 100).toFixed(1)),
      meetsBar: applied.coverage.meetsBar,
    };
  }

  // Authoritatively adopt timelapseResult.declaredCommitRange (clearing stale range when expanded to full history!).
  const declaredCommitRange =
    timelapseResult !== null
      ? (timelapseResult.declaredCommitRange ?? null)
      : (wantTimelapse ? (manifest.declaredCommitRange ?? null) : null);
  const { declaredCommitRange: _staleRange, ...manifestBase } = manifest;
  const updatedManifest = {
    ...manifestBase,
    timelapsePath: effectiveTimelapseRel,
    lastObservedCommit: headFull,
    observedAt: new Date().toISOString(),
    freshness: 'fresh',
    freshnessReason: null,
    ...(declaredCommitRange ? { declaredCommitRange } : {}),
  };
  writeFileAtomic(manifestPath, `${JSON.stringify(updatedManifest, null, 2)}\n`);

  // Attempt live SSE notification via SEC-1-authenticated POST /api/instances/refresh-notify (origin-checked per D-9).
  const { notifyStatus, notifyHttpStatus } = await notifyRunningInstance(notifyUrl, tokenFile, {
    instanceName: manifest.instanceName,
    headCommit: headFull,
  });

  return {
    ok: true,
    command: 'refresh',
    instanceName: manifest.instanceName,
    previousCommit: manifest.lastObservedCommit,
    headCommit: headFull,
    incremental: timelapseResult?.incremental ?? false,
    unchangedFastPath: false,
    newCommits: timelapseResult?.newCommits ?? 0,
    divergenceRebuilt: timelapseResult?.divergenceRebuilt ?? false,
    timelapseFrames: timelapseResult?.frames ?? 0,
    declaredCommitRange,
    freshness: 'fresh',
    coverage: coverageSummary,
    notifyStatus,
    notifyHttpStatus,
  };
}

export async function runServe(args, internalOverrides = {}) {
  const { positionals, flags } = parseFlags(args);
  const rawArg = positionals[0];
  if (!rawArg) {
    throw new Error('Usage: orrery serve <instanceDir|repoPath> [--home <dir>] [--port <port>] [--bind <loopback|tailnet|ip>] [--dev-no-auth]');
  }
  const instanceDir = resolveInstanceDirFromArg(rawArg, flags);
  const manifestPath = resolve(instanceDir, 'orrery.instance.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`No orrery.instance.json found at ${manifestPath}`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const port = flags.has('port')
    ? parseStrictPort(flags.get('port'))
    : internalOverrides.defaultPort !== undefined
      ? internalOverrides.defaultPort
      : process.env.ORRERY_PORT
        ? parseStrictPort(process.env.ORRERY_PORT, 'ORRERY_PORT')
        : Number(manifest.port ?? 4173);
  const bindHost =
    (typeof flags.get('bind') === 'string' && flags.get('bind').trim()) ||
    process.env.ORRERY_BIND_HOST?.trim() ||
    undefined;
  const envDev = (process.env.ORRERY_DEV_NO_AUTH || '').trim().toLowerCase();
  const devNoAuth = flags.get('dev-no-auth') === true || envDev === '1' || envDev === 'true' ? true : undefined;

  const stateDir = resolve(instanceDir, '.orrery-state');
  const snapshotPath = resolve(instanceDir, manifest.snapshotPath || 'snapshot.json');
  const timelapsePath = manifest.timelapsePath ? resolve(instanceDir, manifest.timelapsePath) : undefined;
  const classifierPath = manifest.classifierPath ? resolve(instanceDir, manifest.classifierPath) : undefined;

  const started = await createConsolidatedOrreryDaemon({
    port,
    stateDir,
    ...(bindHost ? { bindHost } : {}),
    ...(devNoAuth ? { devNoAuth } : {}),
    snapshotPath,
    ...(timelapsePath && existsSync(timelapsePath) ? { timelapsePath } : {}),
    ...(classifierPath && existsSync(classifierPath) ? { classifierPath } : {}),
    targetRepo: manifest.targetRepoPath,
    instanceName: manifest.instanceName,
    instanceSlug: manifest.slug,
    instanceHostname: manifest.hostname,
    instanceManifestPath: manifestPath,
  });

  const formatUrlHost = (h) => (h.includes(':') && !h.startsWith('[') ? `[${h}]` : h);
  const listeningUrl = `http://${formatUrlHost(started.daemon.host)}:${started.daemon.port}`;

  // Update .mcp.json baseUrl cleanly when ephemeral port 0 resolved to a concrete local port.
  if (started.daemon.port !== manifest.port) {
    const mcpOutPath = resolve(instanceDir, manifest.mcpConfigPath || '.mcp.json');
    const mcpConfig = buildInstanceMcpConfig({
      instanceName: manifest.instanceName,
      baseUrl: listeningUrl,
      mcpServerEntrypoint: MCP_SERVER_SCRIPT,
      credentialPathHint: started.credentialPath,
    });
    writeFileAtomic(mcpOutPath, `${JSON.stringify(mcpConfig, null, 2)}\n`);
  }

  if (started.surface.devNoAuth) {
    process.stdout.write(
      [
        `${manifest.instanceName} dev server listening at ${listeningUrl}/ (dev-no-auth; SEC-5 + SEC-3 enforced)`,
        `target repo: ${manifest.targetRepoPath} (${manifest.lastObservedCommit?.slice(0, 12) ?? 'unknown'})`,
        `instance dir: ${instanceDir}`,
        '',
      ].join('\n'),
    );
  } else {
    process.stdout.write(
      [
        `${manifest.instanceName} daemon listening at ${listeningUrl}/ (SEC-1 / @syzygy/http-host)`,
        `target repo: ${manifest.targetRepoPath} (${manifest.lastObservedCommit?.slice(0, 12) ?? 'unknown'})`,
        `instance dir: ${instanceDir}`,
        `machine credential at: ${started.credentialPath}`,
        `browser bootstrap token at: ${started.bootstrapTokenPath}`,
        'credential values are never printed; submit browser-bootstrap.token via POST /api/auth/session (or restart with --dev-no-auth for local loopback).',
        '',
      ].join('\n'),
    );
  }

  const listeningPortPath = resolve(stateDir, 'listening.port');
  writeFileAtomic(listeningPortPath, `${started.daemon.port}\n`);
  const cleanupPortFile = () => {
    try {
      if (existsSync(listeningPortPath)) rmSync(listeningPortPath, { force: true });
    } catch {
      // best-effort cleanup
    }
  };

  await closeOnSignal(
    {
      close: async () => {
        cleanupPortFile();
        await started.close();
      },
    },
    {
      onSignal: (signal, listener) => { process.on(signal, listener); },
      announce: (signal) => { process.stdout.write(`${manifest.instanceName}: ${signal} received, shutting down\n`); },
      closeFailed: (cause) => {
        process.stderr.write(`${manifest.instanceName}: close failed: ${cause instanceof Error ? cause.message : String(cause)}\n`);
      },
    },
  );
}

/**
 * One-shot `orrery <repoPath>` / `orrery open <repoPath>`:
 * Resolves a collision-safe instance directory outside the target repo (`$ORRERY_HOME` / XDG default),
 * runs `init` on first sight or idempotent `refresh` when already present, and launches `serve`
 * on a free loopback port (unless `--no-serve` is passed).
 */
export async function runOpen(args) {
  const { positionals, flags } = parseFlags(args);
  const rawRepoPath = positionals[0] || '.';
  const maxCommits = parseOptionalMaxCommits(flags);
  const noServe = flags.get('no-serve') === true;

  const repoCheck = verifyGitRepoHead(rawRepoPath);
  if (!repoCheck.ok) {
    throw new Error(`orrery open failed closed (SEC-3/REQ-016): ${repoCheck.error}`);
  }
  const { realRepo, realToplevel } = repoCheck;
  const rawOutDir = typeof flags.get('out') === 'string' && flags.get('out').trim() ? resolve(flags.get('out').trim()) : null;
  const explicitSlug = typeof flags.get('slug') === 'string' ? flags.get('slug') : undefined;

  let instanceDir;
  let alreadyInitialized;
  let collisionDisambiguated = false;
  let resolvedSlug = explicitSlug;

  if (rawOutDir) {
    instanceDir = rawOutDir;
    const existingTarget = readTargetRepoAtInstanceDir(instanceDir);
    if (existingTarget !== null && existingTarget !== realToplevel) {
      throw new Error(
        `orrery open refused: ${instanceDir} already tracks a different repository (${existingTarget}). Choose another --out directory.`,
      );
    }
    alreadyInitialized = existingTarget === realToplevel;
  } else {
    const orreryHome = resolveOrreryHomeDir(flags);
    const loc = resolveManagedInstanceLocation({
      orreryHome,
      realToplevel,
      ...(explicitSlug ? { explicitSlug } : {}),
      readTargetRepoPathAt: readTargetRepoAtInstanceDir,
    });
    instanceDir = resolve(loc.instanceDir);
    alreadyInitialized = loc.alreadyInitialized;
    collisionDisambiguated = loc.collisionDisambiguated;
    if (collisionDisambiguated) {
      resolvedSlug = loc.projectSlug;
    }
  }

  // SEC-4 fail-closed containment check unconditionally (catches --out OR --home/$ORRERY_HOME pointing inside target repo).
  const resolvedInstanceDir = resolveExistingAncestorRealpath(instanceDir);
  if (isPathInsideOrEqual(resolvedInstanceDir, realRepo) || isPathInsideOrEqual(resolvedInstanceDir, realToplevel)) {
    throw new Error(
      `orrery open refused (SEC-4): instance directory (${resolvedInstanceDir}) resolves inside target git repository (${realToplevel}).`,
    );
  }

  let prepResult;
  let action;
  if (alreadyInitialized && flags.get('force') !== true) {
    action = 'refreshed';
    const refreshArgs = [instanceDir];
    if (maxCommits !== null) refreshArgs.push('--max-commits', String(maxCommits));
    if (flags.get('no-timelapse') === true) refreshArgs.push('--no-timelapse');
    prepResult = await runRefresh(refreshArgs, { enableTimelapse: flags.get('no-timelapse') !== true });
    if (!prepResult.ok) {
      throw new Error(`orrery open refresh failed: ${prepResult.error || 'unknown error'}`);
    }
  } else {
    action = 'initialized';
    const initArgs = [realToplevel, '--out', instanceDir];
    if (resolvedSlug) initArgs.push('--slug', resolvedSlug);
    if (typeof flags.get('classifier') === 'string') initArgs.push('--classifier', String(flags.get('classifier')));
    if (typeof flags.get('hostname') === 'string') initArgs.push('--hostname', String(flags.get('hostname')));
    if (typeof flags.get('name') === 'string') initArgs.push('--name', String(flags.get('name')));
    if (flags.has('port')) initArgs.push('--port', String(flags.get('port')));
    else initArgs.push('--port', '0');
    if (maxCommits !== null) initArgs.push('--max-commits', String(maxCommits));
    if (flags.get('no-timelapse') === true) initArgs.push('--no-timelapse');
    if (flags.get('force') === true) initArgs.push('--force');
    prepResult = await runInit(initArgs);
  }

  if (noServe) {
    return {
      ...prepResult,
      ok: true,
      command: 'open',
      action,
      served: false,
      instanceDir,
      collisionDisambiguated,
    };
  }

  const serveArgs = [instanceDir];
  if (flags.has('port')) serveArgs.push('--port', String(flags.get('port')));
  if (typeof flags.get('bind') === 'string') serveArgs.push('--bind', String(flags.get('bind')));
  if (flags.get('dev-no-auth') === true) serveArgs.push('--dev-no-auth');

  // Default to ephemeral free loopback port (0) unless caller explicitly requested --port or ORRERY_PORT.
  await runServe(serveArgs, { defaultPort: process.env.ORRERY_PORT ? undefined : 0 });
  return { ok: true, command: 'open', action, served: true, instanceDir };
}

export function runList(args) {
  const { flags } = parseFlags(args);
  const orreryHome = resolveOrreryHomeDir(flags);
  const instances = [];
  if (existsSync(orreryHome)) {
    for (const entry of readdirSync(orreryHome).sort()) {
      const dir = resolve(orreryHome, entry);
      const manifestPath = resolve(dir, 'orrery.instance.json');
      if (!existsSync(manifestPath)) continue;
      try {
        const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
        instances.push({
          instanceName: m.instanceName,
          slug: m.slug,
          instanceDir: dir,
          targetRepoPath: m.targetRepoPath,
          lastObservedCommit: m.lastObservedCommit,
          observedAt: m.observedAt,
          freshness: m.freshness,
          declaredCommitRange: m.declaredCommitRange ?? null,
        });
      } catch {
        // Ignore malformed non-instance subdirectories.
      }
    }
  }
  return { ok: true, command: 'list', orreryHome, count: instances.length, instances };
}

export function runStatus(args) {
  const { positionals, flags } = parseFlags(args);
  const rawArg = positionals[0] || '.';
  const instanceDir = resolveInstanceDirFromArg(rawArg, flags);
  const manifestPath = resolve(instanceDir, 'orrery.instance.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`No Orrery instance found for "${rawArg}" (checked ${manifestPath}). Run \`orrery ${rawArg}\` to initialize.`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const repoCheck = verifyGitRepoHead(manifest.targetRepoPath);
  const behindHead = repoCheck.ok && manifest.lastObservedCommit !== repoCheck.headFull;
  return {
    ok: true,
    command: 'status',
    instanceDir,
    instanceName: manifest.instanceName,
    slug: manifest.slug,
    targetRepoPath: manifest.targetRepoPath,
    lastObservedCommit: manifest.lastObservedCommit,
    currentRepoHead: repoCheck.ok ? repoCheck.headFull : null,
    upToDateWithHead: repoCheck.ok ? !behindHead : false,
    repoReadable: repoCheck.ok,
    freshness: manifest.freshness,
    declaredCommitRange: manifest.declaredCommitRange ?? null,
    observedAt: manifest.observedAt,
  };
}

export async function runPr(argv) {
  const { positionals, flags } = parseFlags(argv);
  const rawArg = positionals[0];
  if (!rawArg) {
    throw new Error(
      'Usage: orrery pr <instanceDir|repoPath> --base <ref> --head <ref> [--lcov <path>] [--title <title>] [--number <n>] [--url <url>] [--notify-url <url>] [--token-file <path>] [--out <path>]',
    );
  }
  const instanceDir = resolveInstanceDirFromArg(rawArg, flags);
  const manifestPath = resolve(instanceDir, 'orrery.instance.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`No orrery.instance.json found at ${manifestPath}`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const baseRef = typeof flags.get('base') === 'string' ? flags.get('base') : 'main';
  const headRef = typeof flags.get('head') === 'string' ? flags.get('head') : 'HEAD';
  const lcovPath = typeof flags.get('lcov') === 'string' ? resolve(flags.get('lcov')) : null;
  const rawLcov = lcovPath ? readFileSync(lcovPath, 'utf8') : undefined;
  const prNumber = flags.has('number') ? parseStrictPort(flags.get('number'), '--number') : undefined;
  const title = typeof flags.get('title') === 'string' ? flags.get('title') : undefined;
  const externalUrl = typeof flags.get('url') === 'string' ? flags.get('url') : undefined;

  // SEC-4 fail-closed check on `orrery pr --out <path>` BEFORE running git diff or writing files!
  const prOutPath = typeof flags.get('out') === 'string' ? resolve(flags.get('out')) : null;
  if (prOutPath) {
    const resolvedPrOut = resolveExistingAncestorRealpath(prOutPath);
    const repoCheck = verifyGitRepoHead(manifest.targetRepoPath);
    const repoRoot = repoCheck.ok ? repoCheck.realToplevel : resolve(manifest.targetRepoPath);
    if (isPathInsideOrEqual(resolvedPrOut, repoRoot)) {
      throw new Error(`orrery pr refused (SEC-4): --out path (${resolvedPrOut}) resolves inside target git repository (${repoRoot}).`);
    }
  }

  const prInput = observeGitPullRequest(manifest.targetRepoPath, {
    baseRef,
    headRef,
    ...(Number.isInteger(prNumber) && prNumber > 0 ? { number: prNumber } : {}),
    ...(title ? { title } : {}),
    ...(externalUrl ? { externalUrl } : {}),
    ...(rawLcov ? { coverage: { format: 'lcov', rawLcov, sourceLabel: `CLI LCOV (${lcovPath})` } } : {}),
  });

  const snapshot = JSON.parse(readFileSync(resolve(instanceDir, manifest.snapshotPath || 'snapshot.json'), 'utf8'));
  const classifierPath = manifest.classifierPath ? resolve(instanceDir, manifest.classifierPath) : null;
  const classifier = classifierPath && existsSync(classifierPath) ? JSON.parse(readFileSync(classifierPath, 'utf8')) : null;
  const baseProj = projectCity(snapshot, { viewId: 'home-capability', lensId: 'architecture', includeDocs: true, includeVaults: true });
  const compiled = compilePullRequestDiff(snapshot, baseProj, prInput, { classifier });

  if (prOutPath) {
    writeFileAtomic(prOutPath, JSON.stringify(compiled, null, 2) + '\n');
  }

  let pushed = false;
  let notifyStatus = 'not-requested';
  const notifyUrl = typeof flags.get('notify-url') === 'string' ? flags.get('notify-url').replace(/\/+$/u, '') : null;
  if (notifyUrl) {
    const tokenFile =
      typeof flags.get('token-file') === 'string'
        ? resolve(flags.get('token-file'))
        : resolve(instanceDir, '.orrery-state', CREDENTIAL_FILE_NAME);
    const postRes = await postAuthenticatedJson(`${notifyUrl}/api/prs`, tokenFile, prInput, 'orrery pr');
    pushed = postRes.ok;
    notifyStatus = postRes.ok
      ? `pushed:${postRes.notifyHttpStatus}`
      : postRes.notifyHttpStatus !== null
        ? `failed:${postRes.notifyHttpStatus}`
        : postRes.notifyStatus;
  }

  return {
    ok: true,
    id: compiled.id,
    metadata: compiled.metadata,
    summary: compiled.summary,
    pushed,
    notifyStatus,
  };
}

function printUsage(stream = process.stdout) {
  stream.write(
    [
      'Orrery — Deterministic 3D/Tabular Codebase City CLI (SEC-1/SEC-3/SEC-4/SEC-5)',
      '',
      'One-shot usage:',
      '  orrery <repoPath> [--dev-no-auth] [--port <port>] [--max-commits <N>] [--no-timelapse] [--no-serve]',
      '  orrery open <repoPath> [--out <dir>] [--home <dir>] [--slug <slug>] [--port <port>] [--bind loopback|tailnet] [--dev-no-auth] [--classifier <path>] [--max-commits <N>] [--no-timelapse] [--no-serve]',
      '',
      'Subcommands:',
      '  orrery init <repoPath> [--out <dir>] [--home <dir>] [--slug <slug>] [--port <port>] [--classifier <path>] [--hostname <host>] [--max-commits <N>] [--no-timelapse] [--force]',
      '  orrery refresh <instanceDir|repoPath> [--home <dir>] [--notify-url <url>] [--token-file <path>] [--max-commits <N>] [--force]',
      '  orrery serve <instanceDir|repoPath> [--home <dir>] [--port <port>] [--bind loopback|tailnet] [--dev-no-auth]',
      '  orrery pr <instanceDir|repoPath> --base <ref> --head <ref> [--lcov <path>] [--title <title>] [--number <n>] [--url <url>] [--notify-url <url>] [--out <path>]',
      '  orrery list [--home <dir>]',
      '  orrery status <instanceDir|repoPath> [--home <dir>]',
      '',
      'State directory defaults to $ORRERY_HOME, $XDG_DATA_HOME/orrery, or ~/.local/share/orrery (always outside target repo).',
      '',
    ].join('\n'),
  );
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isExecutedDirectly()) {
  const argv = process.argv.slice(2);
  const [first, ...rest] = argv;
  (async () => {
    if (!first || first === '--help' || first === '-h' || first === 'help') {
      printUsage(process.stdout);
      return;
    }
    if (first === '--version' || first === '-v') {
      process.stdout.write('orrery-cli 1.5.0 (orrery-map-surface v1.5)\n');
      return;
    }
    if (first === 'init') {
      const summary = await runInit(rest);
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    } else if (first === 'refresh') {
      const summary = await runRefresh(rest);
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
      if (!summary.ok) process.exitCode = 1;
    } else if (first === 'serve') {
      await runServe(rest);
    } else if (first === 'pr') {
      const summary = await runPr(rest);
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    } else if (first === 'open') {
      const summary = await runOpen(rest);
      if (summary && summary.served === false) {
        process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
      }
    } else if (first === 'list') {
      const summary = runList(rest);
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    } else if (first === 'status') {
      const summary = runStatus(rest);
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    } else if (!first.startsWith('-') && !KNOWN_SUBCOMMANDS.has(first)) {
      // Shorthand one-shot: `orrery <repoPath> [flags]` === `orrery open <repoPath> [flags]`
      const summary = await runOpen(argv);
      if (summary && summary.served === false) {
        process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
      }
    } else {
      printUsage(process.stderr);
      process.exit(1);
    }
  })().catch((err) => {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
