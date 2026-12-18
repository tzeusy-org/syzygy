#!/usr/bin/env node
/**
 * Orrery Per-Codebase Live-Service Generator & Instance CLI (`REQ-orrery-map-surface-016`):
 *   - `orrery init <repoPath> --out <instanceDir> [--slug <slug>] [--port <port>] [--classifier <path>] [--hostname <host>] [--force]`
 *   - `orrery refresh <instanceDir> [--notify-url <url>] [--token-file <path>]`
 *   - `orrery serve <instanceDir> [--port <port>] [--bind <loopback|tailnet|ip>] [--dev-no-auth]`
 *
 * Strictly obeys:
 *   - SEC-3: zero execution of observed repository code/hooks/tests
 *   - SEC-4: zero writes inside the target repository (realpath containment check)
 *   - SEC-5: fail-closed screening on snapshots, timelapse, classifiers, refinement prompts, and credential-free .mcp.json
 *   - SEC-1 / D19: strict authenticated loopback default; explicit opt-in dev mode; non-deployed Envoy+Authentik template
 */
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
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
  validateDomainClassifierSpec,
} from '../../packages/orrery-core/dist/index.js';
import { closeOnSignal, CREDENTIAL_FILE_NAME } from '../../packages/http-host/dist/index.js';
import { createConsolidatedOrreryDaemon } from '../syzygy/dist/orrery/surface.js';
import { observeGitPullRequest } from '../syzygy/dist/orrery/pr-observer.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OBSERVE_SCRIPT = resolve(__dirname, 'observe.mjs');
const OBSERVE_TIMELAPSE_SCRIPT = resolve(__dirname, 'observe-timelapse.mjs');
const MCP_SERVER_SCRIPT = resolve(__dirname, 'mcp-server.mjs');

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
      // Follow dangling symlinks fail-closed so symlinked --out into repo is caught before mkdirSync!
      const linkTarget = readlinkSync(cursor);
      cursor = resolve(dirname(cursor), linkTarget);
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

function parseFlags(args) {
  const positionals = [];
  const flags = new Map();
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq > 2) {
        flags.set(token.slice(2, eq), token.slice(eq + 1));
      } else {
        const key = token.slice(2);
        const next = args[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags.set(key, next);
          i += 1;
        } else {
          flags.set(key, true);
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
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
    throw new Error('Usage: orrery init <repoPath> --out <instanceDir> [--slug <slug>] [--port <port>] [--classifier <path>] [--hostname <host>] [--force]');
  }

  const repoCheck = verifyGitRepoHead(rawRepoPath);
  if (!repoCheck.ok) {
    throw new Error(`orrery init failed closed (SEC-3/REQ-016): ${repoCheck.error}`);
  }
  const { realRepo, realToplevel, headFull } = repoCheck;
  const derived = deriveInstanceSlug(typeof flags.get('slug') === 'string' ? flags.get('slug') : realToplevel);
  const instanceDir = resolve(typeof rawOutDir === 'string' ? rawOutDir : resolve(process.cwd(), derived.instanceName));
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

  const port = Number.parseInt(String(flags.get('port') ?? '4173'), 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid --port value: ${flags.get('port')}`);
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

  // 1. Read-only snapshot + full-resolution timelapse observation (SEC-3, zero execution).
  const tmpSnapPath = `${snapshotOutPath}.tmp.${process.pid}`;
  runNodeScriptJson(OBSERVE_SCRIPT, [realRepo, tmpSnapPath, derived.projectSlug, projectName]);
  renameSync(tmpSnapPath, snapshotOutPath);

  const skipTimelapse = flags.get('no-timelapse') === true;
  let timelapseMeta = null;
  if (!skipTimelapse) {
    timelapseMeta = runNodeScriptJson(OBSERVE_TIMELAPSE_SCRIPT, [
      realRepo,
      timelapseOutPath,
      derived.projectSlug,
      projectName,
    ]);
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
  const baseUrl = `http://127.0.0.1:${port}`;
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
    port,
  });
  writeFileAtomic(k3sOutPath, k3sYaml);

  // 5. Write orrery.instance.json atomically.
  const manifest = {
    schema: INSTANCE_MANIFEST_SCHEMA,
    slug: derived.projectSlug,
    instanceName: derived.instanceName,
    projectName,
    targetRepoPath: realRepo,
    port,
    hostname,
    lastObservedCommit: headFull,
    observedAt: new Date().toISOString(),
    freshness: 'fresh',
    freshnessReason: null,
    classifierAdoptionStatus: adoptionStatus,
    classifierPath: 'classifier.json',
    snapshotPath: 'snapshot.json',
    timelapsePath: skipTimelapse ? '' : 'timelapse.json',
    mcpConfigPath: '.mcp.json',
    k3sManifestPath: 'k3s-envoy-authentik.yaml',
    refinementPromptPath: refinementPrompt ? 'classifier-refinement-prompt.md' : null,
  };
  writeFileAtomic(manifestOutPath, `${JSON.stringify(manifest, null, 2)}\n`);

  const summary = {
    ok: true,
    command: 'init',
    instanceDir,
    instanceName: manifest.instanceName,
    slug: manifest.slug,
    targetRepoPath: realRepo,
    headCommit: headFull,
    classifierAdoptionStatus: adoptionStatus,
    coverage: {
      classifiedCodeFiles: coverage.classifiedCodeFiles,
      totalCodeFiles: coverage.totalCodeFiles,
      coveragePercent: Number((coverage.coverageRatio * 100).toFixed(1)),
      minBarPercent: Number((coverage.minBar * 100).toFixed(0)),
      meetsBar: coverage.meetsBar,
    },
    timelapseFrames: timelapseMeta?.frames ?? 0,
    refinementPromptPath: refinementPrompt ? refinementOutPath : null,
    mcpConfigPath: mcpOutPath,
    k3sManifestPath: k3sOutPath,
    manifestPath: manifestOutPath,
    warnings,
  };
  return summary;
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

async function notifyRunningInstance(notifyUrl, tokenFile, payload) {
  if (!isAllowedNotifyUrl(notifyUrl)) {
    throw new Error(
      `orrery refresh refused (SEC-1): --notify-url "${notifyUrl}" is not loopback or https://*.ts.net; refusing to send Bearer credential.`,
    );
  }
  const token =
    (process.env.ORRERY_AUTH_TOKEN || '').trim() ||
    (existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : '');
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(notifyUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3000),
    });
    return {
      notifyStatus: res.ok ? 'notified' : res.status === 401 || res.status === 403 ? 'auth-refused' : 'notify-error',
      notifyHttpStatus: res.status,
    };
  } catch {
    return { notifyStatus: 'server-offline', notifyHttpStatus: null };
  }
}

export async function runRefresh(args) {
  const { positionals, flags } = parseFlags(args);
  const rawInstanceDir = positionals[0];
  if (!rawInstanceDir) {
    throw new Error('Usage: orrery refresh <instanceDir> [--notify-url <url>] [--token-file <path>]');
  }
  const instanceDir = resolve(rawInstanceDir);
  const manifestPath = resolve(instanceDir, 'orrery.instance.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`No orrery.instance.json found at ${manifestPath}`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const snapshotOutPath = resolve(instanceDir, manifest.snapshotPath || 'snapshot.json');
  const timelapseOutPath = manifest.timelapsePath ? resolve(instanceDir, manifest.timelapsePath) : null;
  const classifierOutPath = resolve(instanceDir, manifest.classifierPath || 'classifier.json');

  const notifyUrl =
    (typeof flags.get('notify-url') === 'string' && flags.get('notify-url').trim()) ||
    `http://127.0.0.1:${manifest.port || 4173}/api/instances/refresh-notify`;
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

  const { realRepo, headFull } = repoCheck;
  // Stage BOTH snapshot & timelapse into temp files before renaming either (BF-7 atomic refresh)!
  const tmpSnapPath = `${snapshotOutPath}.tmp.${process.pid}`;
  runNodeScriptJson(OBSERVE_SCRIPT, [realRepo, tmpSnapPath, manifest.slug, manifest.projectName]);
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
    const tlArgs = [realRepo, tmpTlPath, manifest.slug, manifest.projectName];
    if (existsSync(timelapseOutPath)) {
      tlArgs.push('--existing', timelapseOutPath);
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

  const updatedManifest = {
    ...manifest,
    lastObservedCommit: headFull,
    observedAt: new Date().toISOString(),
    freshness: 'fresh',
    freshnessReason: null,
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
    newCommits: timelapseResult?.newCommits ?? 0,
    divergenceRebuilt: timelapseResult?.divergenceRebuilt ?? false,
    timelapseFrames: timelapseResult?.frames ?? 0,
    freshness: 'fresh',
    coverage: coverageSummary,
    notifyStatus,
    notifyHttpStatus,
  };
}

export async function runServe(args) {
  const { positionals, flags } = parseFlags(args);
  const rawInstanceDir = positionals[0];
  if (!rawInstanceDir) {
    throw new Error('Usage: orrery serve <instanceDir> [--port <port>] [--bind <loopback|tailnet|ip>] [--dev-no-auth]');
  }
  const instanceDir = resolve(rawInstanceDir);
  const manifestPath = resolve(instanceDir, 'orrery.instance.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`No orrery.instance.json found at ${manifestPath}`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const port = flags.has('port')
    ? Number.parseInt(String(flags.get('port')), 10)
    : process.env.ORRERY_PORT
      ? Number.parseInt(process.env.ORRERY_PORT, 10)
      : Number(manifest.port || 4173);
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

  if (started.surface.devNoAuth) {
    process.stdout.write(
      [
        `${manifest.instanceName} dev server listening at http://${started.daemon.host}:${started.daemon.port}/ (dev-no-auth; SEC-5 + SEC-3 enforced)`,
        `target repo: ${manifest.targetRepoPath} (${manifest.lastObservedCommit?.slice(0, 12) ?? 'unknown'})`,
        '',
      ].join('\n'),
    );
  } else {
    process.stdout.write(
      [
        `${manifest.instanceName} daemon listening at http://${started.daemon.host}:${started.daemon.port}/ (SEC-1 / @syzygy/http-host)`,
        `machine credential at: ${started.credentialPath}`,
        `browser bootstrap token at: ${started.bootstrapTokenPath}`,
        'credential values are never printed; submit browser-bootstrap.token via POST /api/auth/session.',
        '',
      ].join('\n'),
    );
  }

  await closeOnSignal(started, {
    onSignal: (signal, listener) => { process.on(signal, listener); },
    announce: (signal) => { process.stdout.write(`${manifest.instanceName}: ${signal} received, shutting down\n`); },
    closeFailed: (cause) => {
      process.stderr.write(`${manifest.instanceName}: close failed: ${cause instanceof Error ? cause.message : String(cause)}\n`);
    },
  });
}

export async function runPr(argv) {
  const { positional, flags } = parseFlags(argv);
  const rawInstanceDir = positional[0];
  if (!rawInstanceDir) {
    throw new Error(
      'Usage: orrery pr <instanceDir> --base <ref> --head <ref> [--lcov <path>] [--title <title>] [--number <n>] [--url <url>] [--notify-url <url>] [--token-file <path>] [--out <path>]',
    );
  }
  const instanceDir = resolve(rawInstanceDir);
  const manifestPath = resolve(instanceDir, 'orrery.instance.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`No orrery.instance.json found at ${manifestPath}`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const baseRef = typeof flags.get('base') === 'string' ? flags.get('base') : 'main';
  const headRef = typeof flags.get('head') === 'string' ? flags.get('head') : 'HEAD';
  const lcovPath = typeof flags.get('lcov') === 'string' ? resolve(flags.get('lcov')) : null;
  const rawLcov = lcovPath ? readFileSync(lcovPath, 'utf8') : undefined;
  const prNumber = flags.has('number') ? Number.parseInt(String(flags.get('number')), 10) : undefined;
  const title = typeof flags.get('title') === 'string' ? flags.get('title') : undefined;
  const externalUrl = typeof flags.get('url') === 'string' ? flags.get('url') : undefined;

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

  if (typeof flags.get('out') === 'string') {
    writeFileAtomic(resolve(flags.get('out')), JSON.stringify(compiled, null, 2) + '\n');
  }

  let pushed = false;
  let notifyStatus = 'not-requested';
  const notifyUrl = typeof flags.get('notify-url') === 'string' ? flags.get('notify-url').replace(/\/+$/u, '') : null;
  if (notifyUrl) {
    const tokenFile =
      typeof flags.get('token-file') === 'string'
        ? resolve(flags.get('token-file'))
        : resolve(instanceDir, '.orrery-state', CREDENTIAL_FILE_NAME);
    const headers = { 'Content-Type': 'application/json' };
    if (existsSync(tokenFile)) {
      headers['Authorization'] = `Bearer ${readFileSync(tokenFile, 'utf8').trim()}`;
    }
    const resp = await fetch(`${notifyUrl}/api/prs`, {
      method: 'POST',
      headers,
      body: JSON.stringify(prInput),
    });
    pushed = resp.ok;
    notifyStatus = resp.ok ? `pushed:${resp.status}` : `failed:${resp.status}`;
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

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [cmd, ...rest] = process.argv.slice(2);
  (async () => {
    if (cmd === 'init') {
      const summary = await runInit(rest);
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    } else if (cmd === 'refresh') {
      const summary = await runRefresh(rest);
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
      if (!summary.ok) process.exitCode = 1;
    } else if (cmd === 'serve') {
      await runServe(rest);
    } else if (cmd === 'pr') {
      const summary = await runPr(rest);
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    } else {
      process.stderr.write(
        'Usage: orrery <init|refresh|serve|pr> ...\n' +
          '  orrery init <repoPath> --out <instanceDir> [--slug <slug>] [--port <port>] [--classifier <path>] [--hostname <host>] [--force]\n' +
          '  orrery refresh <instanceDir> [--notify-url <url>] [--token-file <path>]\n' +
          '  orrery serve <instanceDir> [--port <port>] [--bind loopback|tailnet] [--dev-no-auth]\n' +
          '  orrery pr <instanceDir> --base <ref> --head <ref> [--lcov <path>] [--title <title>] [--number <n>] [--url <url>] [--notify-url <url>] [--out <path>]\n',
      );
      process.exit(1);
    }
  })().catch((err) => {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
