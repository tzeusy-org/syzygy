#!/usr/bin/env node
/**
 * Read-only, zero-execution multi-repository CLI latency & signal-quality benchmark harness
 * (`REQ-orrery-map-surface-016`, `CC-PERF-3`, `SEC-3`, `SEC-4`, `VIS-2`).
 *
 * Measures one-shot `orrery <repo>` cold snapshot (`--no-timelapse`), bounded history
 * (`--max-commits <N>`), full commit history (`1..HEAD`), idempotent repeat launch,
 * `projectCity()` Home projection latency, static import coverage, and test-linkage
 * breakdown across arbitrary local git repositories without ever writing inside them.
 *
 * Usage:
 *   node apps/orrery-study/benchmark-cli.mjs --repo slug=/abs/path [--repo ...] [--max-commits 300] [--timeout-ms 120000] [--out path.json]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import {
  ISOLATED_GIT_CONFIG_ARGS,
  projectCity,
  screenTextFailClosed,
  SEC5_WITHHELD_PLACEHOLDER,
} from '../../packages/orrery-core/dist/index.js';
import {
  assertOutsideGitWorkTree,
  SANITIZED_GIT_ENV,
} from './lib/path-guards.mjs';

function resolveOrreryImplementationSha() {
  try {
    const real = realpathSync(resolve(__dirname));
    return execFileSync(
      'git',
      [...ISOLATED_GIT_CONFIG_ARGS, '-c', `safe.directory=${real}`, '-C', real, 'rev-parse', 'HEAD'],
      { env: SANITIZED_GIT_ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    ).trim();
  } catch {
    return null;
  }
}

function sanitizeBenchText(raw) {
  if (!raw) return null;
  const redacted = String(raw).replace(/(?:\/[A-Za-z0-9._-]+){2,}/gu, '<redacted-path>').slice(0, 400);
  const screened = screenTextFailClosed(redacted);
  return screened.ok ? screened.text : SEC5_WITHHELD_PLACEHOLDER;
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI_PATH = resolve(__dirname, 'orrery-cli.mjs');

function parseArgs(argv) {
  const repos = [];
  let maxCommits = 300;
  let timeoutMs = 120_000;
  let outPath = null;
  let skipFull = false;

  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--repo' && argv[i + 1]) {
      const spec = argv[i + 1];
      const eq = spec.indexOf('=');
      if (eq > 0) {
        repos.push({ slug: spec.slice(0, eq), path: resolve(spec.slice(eq + 1)) });
      } else {
        const p = resolve(spec);
        repos.push({ slug: p.split('/').filter(Boolean).pop() || 'repo', path: p });
      }
      i += 1;
    } else if (a === '--max-commits' && argv[i + 1]) {
      maxCommits = Number.parseInt(argv[i + 1], 10);
      i += 1;
    } else if (a === '--timeout-ms' && argv[i + 1]) {
      timeoutMs = Number.parseInt(argv[i + 1], 10);
      i += 1;
    } else if (a === '--out' && argv[i + 1]) {
      outPath = resolve(argv[i + 1]);
      i += 1;
    } else if (a === '--skip-full') {
      skipFull = true;
    } else if (!a.startsWith('-')) {
      const p = resolve(a);
      repos.push({ slug: p.split('/').filter(Boolean).pop() || 'repo', path: p });
    }
  }
  return { repos, maxCommits, timeoutMs, outPath, skipFull };
}

function runCli(args, timeoutMs) {
  const t0 = performance.now();
  try {
    const out = execFileSync(process.execPath, [CLI_PATH, ...args], {
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, ms: Number((performance.now() - t0).toFixed(1)), json: JSON.parse(out.trim()) };
  } catch (err) {
    return {
      ok: false,
      ms: Number((performance.now() - t0).toFixed(1)),
      error: sanitizeBenchText(err?.stderr || err?.message || String(err)),
    };
  }
}

function readManifestArtifact(instDir, key, fallback) {
  try {
    const mf = JSON.parse(readFileSync(resolve(instDir, 'orrery.instance.json'), 'utf8'));
    if (typeof mf?.[key] === 'string' && mf[key].trim()) return resolve(instDir, mf[key].trim());
  } catch {
    // fallback
  }
  return resolve(instDir, fallback);
}

function measureQuality(instanceDir) {
  const snapPath = readManifestArtifact(instanceDir, 'snapshotPath', 'snapshot.json');
  const snapshotBytes = statSync(snapPath).size;
  const snap = JSON.parse(readFileSync(snapPath, 'utf8'));
  const tProj = performance.now();
  const proj = projectCity(snap, {
    viewId: 'home-capability',
    lensId: 'architecture',
    includeDocs: true,
    includeVaults: true,
  });
  const projectCityMs = Number((performance.now() - tProj).toFixed(1));

  const codeFiles = snap.files.filter((f) => f.resourceKind === 'code');
  const testFiles = snap.files.filter((f) => f.resourceKind === 'test');
  const vaults = snap.files.filter((f) => f.resourceKind === 'vault');
  const byLang = {};
  const byTestLinkage = {};
  let withImports = 0;
  let totalImports = 0;

  for (const f of codeFiles) {
    byLang[f.language] = (byLang[f.language] || 0) + 1;
    byTestLinkage[f.testLinkage] = (byTestLinkage[f.testLinkage] || 0) + 1;
    if ((f.imports?.length || 0) > 0) withImports += 1;
    totalImports += f.imports?.length || 0;
  }

  return {
    snapshotBytes,
    projectCityMs,
    quality: {
      codeFiles: codeFiles.length,
      testFiles: testFiles.length,
      vaultParcels: vaults.length,
      vaultCollapsed: vaults.reduce((s, v) => s + (v.vaultMemberCount || 0), 0),
      capabilities: snap.capabilities.length,
      districtsProjected: proj.districts.length,
      staticImportEdges: totalImports,
      codeFilesWithImportsPct: codeFiles.length ? Number(((withImports / codeFiles.length) * 100).toFixed(1)) : null,
      byLang,
      byTestLinkage,
    },
  };
}

function main() {
  const opts = parseArgs(process.argv);
  if (opts.repos.length === 0) {
    process.stderr.write(
      'Usage: node apps/orrery-study/benchmark-cli.mjs --repo slug=/path/to/repo [--max-commits 300] [--out path.json]\n',
    );
    process.exit(1);
  }

  // SEC-4 fail-closed containment check on --out against every target repository BEFORE running!
  if (opts.outPath) {
    for (const target of opts.repos) {
      if (!existsSync(target.path)) continue;
      try {
        assertOutsideGitWorkTree(opts.outPath, target.path, 'benchmark-cli');
      } catch (err) {
        process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
        process.exit(1);
      }
    }
  }

  const work = mkdtempSync(join(tmpdir(), 'orrery-cli-bench-'));
  const results = [];

  try {
    for (const target of opts.repos) {
      const safeSlug = sanitizeBenchText(target.slug) || 'repo';
      if (!existsSync(target.path)) {
        results.push({ slug: safeSlug, ok: false, error: `Target repository path does not exist (${safeSlug})` });
        continue;
      }

      const homeFast = join(work, `${safeSlug}-fast`);
      const homeBounded = join(work, `${safeSlug}-bounded`);
      const homeFull = join(work, `${safeSlug}-full`);

      // 1. One-shot cold snapshot (`--no-timelapse --no-serve`)
      const fastOpen = runCli([target.path, '--home', homeFast, '--no-timelapse', '--no-serve'], opts.timeoutMs);
      const metrics = fastOpen.ok ? measureQuality(fastOpen.json.instanceDir) : null;

      // 2. One-shot bounded timelapse (`--max-commits N --no-serve`)
      const boundedOpen = runCli(
        [target.path, '--home', homeBounded, '--max-commits', String(opts.maxCommits), '--no-serve'],
        opts.timeoutMs,
      );
      const boundedTlPath = boundedOpen.ok ? readManifestArtifact(boundedOpen.json.instanceDir, 'timelapsePath', 'timelapse.json') : null;
      const boundedTimelapseBytes = boundedTlPath && existsSync(boundedTlPath) ? statSync(boundedTlPath).size : null;

      // 3. One-shot full history (`1..HEAD`, `--no-serve`)
      const fullOpen = opts.skipFull
        ? null
        : runCli([target.path, '--home', homeFull, '--no-serve'], opts.timeoutMs);
      const fullTlPath = fullOpen?.ok ? readManifestArtifact(fullOpen.json.instanceDir, 'timelapsePath', 'timelapse.json') : null;
      const fullTimelapseBytes = fullTlPath && existsSync(fullTlPath) ? statSync(fullTlPath).size : null;

      // 4. Repeat one-shot steady-state (idempotent unchanged fast-path)
      const repeatHome = fullOpen?.ok ? homeFull : boundedOpen.ok ? homeBounded : homeFast;
      const repeatOpen = runCli([target.path, '--home', repeatHome, '--no-serve'], opts.timeoutMs);

      const row = {
        slug: safeSlug,
        headCommit: fastOpen.ok ? (fastOpen.json.headCommit ?? null) : null,
        fastOpenMs: fastOpen.ms,
        fastOpenOk: fastOpen.ok,
        fastOpenErr: fastOpen.ok ? null : fastOpen.error,
        boundedOpenMs: boundedOpen.ms,
        boundedOpenOk: boundedOpen.ok,
        boundedOpenErr: boundedOpen.ok ? null : boundedOpen.error,
        boundedFrames: boundedOpen.ok ? boundedOpen.json.timelapseFrames : null,
        boundedDeclaredRange: boundedOpen.ok ? boundedOpen.json.declaredCommitRange ?? null : null,
        boundedTimelapseBytes,
        fullOpenMs: fullOpen?.ms ?? null,
        fullOpenOk: fullOpen?.ok ?? null,
        fullOpenErr: fullOpen && !fullOpen.ok ? fullOpen.error : null,
        fullFrames: fullOpen?.ok ? fullOpen.json.timelapseFrames : null,
        fullTimelapseBytes,
        warmRepeatOpenMs: repeatOpen.ms,
        warmRepeatOpenOk: repeatOpen.ok,
        warmRepeatUnchangedFastPath: repeatOpen.ok ? Boolean(repeatOpen.json.unchangedFastPath) : false,
        snapshotBytes: metrics?.snapshotBytes ?? null,
        projectCityMs: metrics?.projectCityMs ?? null,
        bootstrapCoveragePct: fastOpen.ok ? fastOpen.json.coverage?.coveragePercent ?? null : null,
        quality: metrics?.quality ?? null,
      };
      results.push(row);
      const importsDisp =
        row.quality == null
          ? 'unknown'
          : row.quality.codeFilesWithImportsPct === null
            ? `${row.quality.staticImportEdges} (N/A)`
            : `${row.quality.staticImportEdges} (${row.quality.codeFilesWithImportsPct}%)`;
      process.stderr.write(
        `[bench] ${safeSlug}: fast=${row.fastOpenMs}ms bounded(${opts.maxCommits})=${row.boundedOpenOk ? `${row.boundedOpenMs}ms (${row.boundedFrames}f)` : 'ERR'} full=${row.fullOpenOk ? `${row.fullOpenMs}ms (${row.fullFrames}f)` : row.fullOpenOk === false ? 'ERR' : 'skip'} repeat=${row.warmRepeatOpenMs}ms imports=${importsDisp}\n`,
      );
    }

    const report = {
      schemaVersion: 'map-benchmark-cli/1.0',
      epistemicStatus: 'Observed',
      purpose: 'Read-only multi-repository CLI latency and multi-language signal-quality benchmark (REQ-orrery-map-surface-016, CC-PERF-3, SEC-3).',
      recordedAt: new Date().toISOString(),
      implementationCommit: resolveOrreryImplementationSha(),
      runtime: {
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
      },
      options: {
        maxCommits: opts.maxCommits,
        timeoutMs: opts.timeoutMs,
        zeroObservedCodeExecution: true,
      },
      results,
    };

    const jsonText = `${JSON.stringify(report, null, 2)}\n`;
    if (opts.outPath) {
      mkdirSync(dirname(opts.outPath), { recursive: true });
      writeFileSync(opts.outPath, jsonText, 'utf8');
    }
    process.stdout.write(jsonText);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

main();
