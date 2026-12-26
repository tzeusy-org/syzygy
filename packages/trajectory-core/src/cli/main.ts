import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { isClosed } from '../core/graph.js';
import { renderTrajectoryHtml } from '../core/render.js';
import { toSiteContract } from '../core/site-contract.js';
import type { EditorialOverlay, TrajectorySnapshot } from '../core/types.js';
import { validateSnapshot } from '../core/validate.js';
import { benchmarkRepo, benchmarkSynthetic, formatBenchmarkMarkdown, type BenchmarkRow } from './benchmark.js';
import { buildSnapshot, type BuildSnapshotOptions, type TrackerMode } from './build.js';
import { inspectGitHead } from './collect-git.js';
import { exportProfile02 } from './export-v02.js';
import {
  assertOutsideRepo,
  defaultOutputDir,
  findEnclosingGitRoot,
  resolvePathFailClosed,
  trajectoryStateRoot,
} from './paths.js';
import { isAllowedBindHost, startLocalServer, writeFileAtomic } from './serve.js';

export { buildSnapshot, type BuildSnapshotOptions, type TrackerMode };

const VALID_TRACKERS = new Set<TrackerMode>(['auto', 'beads', 'github', 'git-only']);

function usage(): string {
  return [
    'Usage:',
    '  trajectory <repo-path> [options]          Generate offline Trajectory site + snapshot.json',
    '  trajectory open <repo-path> [options]     Generate and serve on loopback (SEC-1)',
    '  trajectory status <repo-path> [--out dir] Show summary of latest generated snapshot',
    '  trajectory list                           List generated Trajectory sites in XDG state dir',
    '  trajectory validate <snapshot.json>       Validate snapshot schema and graph invariants',
    '  trajectory export-site <snapshot.json> --out <trajectory.json> [--repo <dir>]',
    '  trajectory export-v02 <snapshot.json> --out <dir> [--max-items <n>] [--repo <dir>]',
    '  trajectory benchmark [--synthetic] [--repos <dir1,dir2>] [--tracker <mode>] [--max-commits <n>] [--out <file>]',
    '',
    'Options:',
    '  --out <dir>            Output directory (default: XDG state dir outside target repo)',
    '  --tracker <mode>       auto | beads | github | git-only (default: auto)',
    '  --since <snapshot>     Explicit prior snapshot.json for Change review deltas',
    '  --no-since             Disable automatic delta loading from prior output snapshot.json',
    '  --overlay <file>       Editorial overlay JSON (bets, guidance, area rules, capability labels)',
    '  --site-json <file>     Also write site-contract v1 trajectory.json',
    '  --no-history           Skip per-item bd history/comments loops (auto-skipped >500 items)',
    '  --full-html            Disable >30d closed-item HTML prose compaction (auto-enabled >1000 items)',
    '  --max-commits <n>      Max commits to scan (default: 10000)',
    '  --serve                Start SEC-1 loopback preview server with advisory /feedback API',
    '  --host <host>          Bind host for --serve: 127.0.0.1, localhost, or ::1 only (use tailscale serve for tailnet)',
    '  --port <n>             Bind port for --serve (default: 0 ephemeral)',
    '',
  ].join('\n');
}

function parseTrackerMode(raw: string | undefined): TrackerMode {
  if (raw === undefined) return 'auto';
  if (!VALID_TRACKERS.has(raw as TrackerMode)) {
    throw new Error(`Invalid --tracker value "${raw}". Expected one of: auto, beads, github, git-only`);
  }
  return raw as TrackerMode;
}

function parseStrictInt(raw: string | undefined, name: string, fallback: number, min: number, max: number): number {
  if (raw === undefined) return fallback;
  if (!/^\d+$/.test(raw)) {
    throw new Error(`Invalid ${name} value: "${raw}" (expected integer ${min}..${max})`);
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`Invalid ${name} value: "${raw}" (expected integer ${min}..${max})`);
  }
  return n;
}

/** Shared admission path: read JSON file, validate TrajectorySnapshot invariants, or throw concise error. */
function loadValidatedSnapshot(filePath: string, label = 'snapshot'): TrajectorySnapshot {
  let raw: string;
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch (err) {
    throw new Error(`Cannot read ${label} "${filePath}": ${err instanceof Error ? err.message : String(err)}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Invalid JSON in ${label} "${filePath}": ${err instanceof Error ? err.message : String(err)}`);
  }
  const snapshot = parsed as TrajectorySnapshot;
  const issues = validateSnapshot(snapshot);
  if (issues.length > 0) {
    throw new Error(`Invalid ${label} "${filePath}": ${issues.slice(0, 5).map((i) => `${i.code}: ${i.message}`).join('; ')}`);
  }
  return snapshot;
}

/**
 * SEC-4 guard for standalone export commands: refuses writing inside an explicitly provided `--repo`
 * OR inside any enclosing Git checkout whose HEAD matches the snapshot's observed commit SHA.
 */
async function assertExportOutsideObservedRepo(outPath: string, snapshot: TrajectorySnapshot, explicitRepo?: string): Promise<void> {
  if (explicitRepo) {
    assertOutsideRepo(outPath, explicitRepo);
  }
  const absOut = resolve(outPath);
  const enclosing = findEnclosingGitRoot(dirname(absOut)) ?? findEnclosingGitRoot(absOut);
  if (enclosing && snapshot.sha) {
    const head = await inspectGitHead(enclosing);
    if (head.sha && head.sha === snapshot.sha) {
      throw new Error(
        `Refusing to write export inside observed repository checkout (SEC-4): ${outPath} is inside ${enclosing} (HEAD matches snapshot ${snapshot.sha.slice(0, 12)}).`,
      );
    }
  }
}

function loadCompatiblePriorSnapshot(
  snapPath: string,
  expectedProject: string,
  requestedTracker: TrackerMode,
): TrajectorySnapshot | undefined {
  if (!existsSync(snapPath)) return undefined;
  try {
    const prior = loadValidatedSnapshot(snapPath, 'prior snapshot');
    if (prior.project.name !== expectedProject) {
      process.stderr.write(`warning: ignoring prior snapshot for different project "${prior.project.name}"\n`);
      return undefined;
    }
    if (requestedTracker !== 'auto' && prior.project.tracker !== requestedTracker) {
      process.stderr.write(`warning: ignoring prior snapshot from different tracker "${prior.project.tracker}"\n`);
      return undefined;
    }
    if (Date.parse(prior.at) > Date.now() + 60_000) {
      process.stderr.write(`warning: ignoring future-dated prior snapshot (${prior.at})\n`);
      return undefined;
    }
    return prior;
  } catch (err) {
    process.stderr.write(`warning: ignoring prior snapshot (${err instanceof Error ? err.message : String(err)})\n`);
    return undefined;
  }
}

function loadOverlay(filePath: string): EditorialOverlay {
  let raw: string;
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch (err) {
    throw new Error(`Cannot read --overlay "${filePath}": ${err instanceof Error ? err.message : String(err)}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Invalid JSON in --overlay "${filePath}": ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Invalid --overlay "${filePath}": expected JSON object`);
  }
  return parsed as EditorialOverlay;
}

async function runCliInner(argv: string[]): Promise<number> {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(usage());
    return 0;
  }

  const cmd = argv[0]!;

  if (cmd === 'validate') {
    const parsed = parseArgs({ args: argv.slice(1), allowPositionals: true, strict: true });
    if (parsed.positionals.length !== 1) {
      throw new Error('Usage: trajectory validate <snapshot.json>');
    }
    const snapshot = loadValidatedSnapshot(parsed.positionals[0]!);
    process.stdout.write(`valid: ${snapshot.items.length} items, ${snapshot.areas.length} areas\n`);
    return 0;
  }

  if (cmd === 'export-site') {
    const parsed = parseArgs({
      args: argv.slice(1),
      allowPositionals: true,
      strict: true,
      options: {
        out: { type: 'string' },
        repo: { type: 'string' },
      },
    });
    const file = parsed.positionals[0];
    const out = parsed.values.out;
    if (!file || !out || parsed.positionals.length !== 1) {
      throw new Error('Usage: trajectory export-site <snapshot.json> --out <trajectory.json> [--repo <dir>]');
    }
    const snapshot = loadValidatedSnapshot(file);
    await assertExportOutsideObservedRepo(out, snapshot, parsed.values.repo);
    const record = toSiteContract(snapshot);
    const absOut = resolve(out);
    mkdirSync(dirname(absOut), { recursive: true, mode: 0o700 });
    writeFileAtomic(absOut, JSON.stringify(record, null, 2) + '\n', 0o600);
    process.stdout.write(`exported: ${record.entities.length} entities, ${record.links.length} links -> ${absOut}\n`);
    return 0;
  }

  if (cmd === 'export-v02') {
    const parsed = parseArgs({
      args: argv.slice(1),
      allowPositionals: true,
      strict: true,
      options: {
        out: { type: 'string' },
        'max-items': { type: 'string' },
        repo: { type: 'string' },
      },
    });
    const file = parsed.positionals[0];
    const outDir = parsed.values.out;
    if (!file || !outDir || parsed.positionals.length !== 1) {
      throw new Error('Usage: trajectory export-v02 <snapshot.json> --out <dir> [--max-items <n>] [--repo <dir>]');
    }
    const maxItems = parseStrictInt(parsed.values['max-items'], '--max-items', 50, 1, 65);
    const snapshot = loadValidatedSnapshot(file);
    await assertExportOutsideObservedRepo(outDir, snapshot, parsed.values.repo);
    const exported = exportProfile02(snapshot, { maxItems });
    const absOut = resolve(outDir);
    mkdirSync(absOut, { recursive: true, mode: 0o700 });
    writeFileAtomic(join(absOut, 'snapshot.nt'), exported.ntriples, 0o600);
    writeFileAtomic(join(absOut, 'authority.json'), JSON.stringify(exported.authority, null, 2) + '\n', 0o600);
    process.stdout.write(
      `exported-v02: ${exported.includedItems}/${exported.totalItems} items (${exported.tripleCount} triples, ${exported.coverage}) -> ${absOut}\n`,
    );
    return 0;
  }

  if (cmd === 'status') {
    const parsed = parseArgs({
      args: argv.slice(1),
      allowPositionals: true,
      strict: true,
      options: { out: { type: 'string' } },
    });
    if (parsed.positionals.length !== 1) {
      throw new Error('Usage: trajectory status <repo-path> [--out <dir>]');
    }
    const outDir = resolve(parsed.values.out ?? defaultOutputDir(resolve(parsed.positionals[0]!)));
    const snapPath = join(outDir, 'snapshot.json');
    if (!existsSync(snapPath)) {
      throw new Error(`No Trajectory snapshot found at ${snapPath}`);
    }
    const snap = loadValidatedSnapshot(snapPath);
    const cov = snap.coverage;
    const trackerUnavailable = ['absent', 'unreadable', 'not-attempted'].includes(cov.trackerStatus);
    const openCount = snap.items.filter((t) => !isClosed(t)).length;
    const blockedCount = snap.items.filter((t) => !isClosed(t) && t.status === 'blocked').length;
    const itemsLine = trackerUnavailable
      ? `unknown (${cov.trackerStatus}: ${cov.trackerReason ?? 'no tracker read'})`
      : cov.populationComplete
        ? `${snap.items.length} total (${openCount} open, ${blockedCount} blocked)`
        : `${snap.items.length} shown (${openCount} open, ${blockedCount} blocked); total unknown (${cov.trackerReason ?? 'partial'})`;
    process.stdout.write(
      [
        `project:  ${snap.project.name} (${snap.project.tracker}, ${cov.trackerStatus})`,
        `captured: ${snap.at}${snap.previous ? ` (since ${snap.previous})` : ''}`,
        `head:     ${snap.sha || 'none'}`,
        `items:    ${itemsLine}`,
        `withheld: ${cov.withheldTitles} titles, ${cov.withheldFields} fields`,
        `digest:   ${snap.digest ?? 'none'}`,
        `html:     ${join(outDir, 'index.html')}`,
      ].join('\n') + '\n',
    );
    return 0;
  }

  if (cmd === 'list') {
    const parsed = parseArgs({ args: argv.slice(1), allowPositionals: true, strict: true });
    if (parsed.positionals.length > 0) {
      throw new Error(`Unknown list argument(s): ${parsed.positionals.join(' ')}`);
    }
    const root = trajectoryStateRoot();
    if (!existsSync(root)) {
      process.stdout.write(`No Trajectory sites found in ${root}\n`);
      return 0;
    }
    const entries = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).sort((a, b) => a.name.localeCompare(b.name));
    const rows: string[] = [];
    for (const entry of entries) {
      const dir = join(root, entry.name);
      const snapPath = join(dir, 'snapshot.json');
      if (!existsSync(snapPath)) continue;
      try {
        const snap = loadValidatedSnapshot(snapPath);
        const cov = snap.coverage;
        const unavailable = ['absent', 'unreadable', 'not-attempted'].includes(cov.trackerStatus);
        const openCount = snap.items.filter((t) => !isClosed(t)).length;
        const countText = unavailable
          ? `unknown (${cov.trackerStatus})`
          : cov.populationComplete
            ? `${snap.items.length} items (${openCount} open)`
            : `${snap.items.length}+ items (${openCount} open, partial)`;
        rows.push(`${snap.project.name}\t${snap.project.tracker}\t${countText}\t${snap.at}\t${dir}`);
      } catch {
        rows.push(`${entry.name}\tunreadable\t-\t-\t${dir}`);
      }
    }
    process.stdout.write((rows.length === 0 ? `No Trajectory sites found in ${root}` : rows.join('\n')) + '\n');
    return 0;
  }

  if (cmd === 'benchmark') {
    const parsed = parseArgs({
      args: argv.slice(1),
      allowPositionals: true,
      strict: true,
      options: {
        synthetic: { type: 'boolean', default: false },
        repos: { type: 'string' },
        tracker: { type: 'string' },
        'max-commits': { type: 'string' },
        out: { type: 'string' },
      },
    });
    if (parsed.positionals.length > 0) {
      throw new Error(`Unknown benchmark argument(s): ${parsed.positionals.join(' ')}`);
    }
    const tracker = parseTrackerMode(parsed.values.tracker);
    const maxCommits = parseStrictInt(parsed.values['max-commits'], '--max-commits', 10_000, 1, 1_000_000);
    const repoPaths = parsed.values.repos
      ? parsed.values.repos.split(',').map((s) => s.trim()).filter(Boolean).map((s) => resolve(s))
      : [];
    const outFile = parsed.values.out;
    if (outFile) {
      for (const r of repoPaths) assertOutsideRepo(outFile, r);
    }
    const rows: BenchmarkRow[] = [];
    if (parsed.values.synthetic || repoPaths.length === 0) {
      rows.push(...(await benchmarkSynthetic([100, 1000, 5000])));
    }
    for (const abs of repoPaths) {
      if (!existsSync(abs)) {
        process.stderr.write(`Skipping missing repo path: ${abs}\n`);
        continue;
      }
      rows.push(await benchmarkRepo(abs, basename(abs), { maxCommits, withHistory: false, tracker }));
    }
    const now = new Date().toISOString();
    const report = outFile?.endsWith('.json')
      ? JSON.stringify({ generatedAt: now, node: process.version, rows }, null, 2) + '\n'
      : formatBenchmarkMarkdown(rows, now);
    if (outFile) {
      const absOut = resolve(outFile);
      mkdirSync(dirname(absOut), { recursive: true, mode: 0o755 });
      writeFileAtomic(absOut, report, 0o644);
      process.stdout.write(`benchmark report written -> ${absOut}\n`);
    } else {
      process.stdout.write(report);
    }
    const failed = rows.filter((r) => r.validationIssues > 0 || !r.offlineAssetClean || !r.noScriptBreakout);
    return failed.length > 0 ? 1 : 0;
  }

  // Default one-shot mode (`trajectory <repo-path>`) and `trajectory open <repo-path>`
  const openMode = cmd === 'open';
  const parsed = parseArgs({
    args: openMode ? argv.slice(1) : argv,
    allowPositionals: true,
    strict: true,
    options: {
      out: { type: 'string' },
      tracker: { type: 'string' },
      since: { type: 'string' },
      'no-since': { type: 'boolean', default: false },
      overlay: { type: 'string' },
      'site-json': { type: 'string' },
      'max-commits': { type: 'string' },
      host: { type: 'string' },
      port: { type: 'string' },
      'no-history': { type: 'boolean', default: false },
      'full-html': { type: 'boolean', default: false },
      serve: { type: 'boolean', default: false },
    },
  });

  if (parsed.positionals.length !== 1) {
    throw new Error(usage());
  }
  const repoPath = parsed.positionals[0]!;
  const tracker = parseTrackerMode(parsed.values.tracker);
  const maxCommits = parseStrictInt(parsed.values['max-commits'], '--max-commits', 10_000, 1, 1_000_000);
  const port = parseStrictInt(parsed.values.port, '--port', 0, 0, 65535);
  const serve = openMode || parsed.values.serve;
  const host = (parsed.values.host ?? '127.0.0.1').trim();

  // Fail-fast SEC-1 check BEFORE collection or filesystem writes.
  if (serve && !isAllowedBindHost(host)) {
    throw new Error(
      `Refusing unsafe bind address (SEC-1): "${host}". Plain HTTP is restricted to loopback (127.0.0.1, localhost, ::1); use tailscale serve for tailnet access.`,
    );
  }

  const absRepo = resolve(repoPath);
  if (!existsSync(absRepo)) {
    throw new Error(`Target path does not exist: ${absRepo}`);
  }
  const outDir = resolve(parsed.values.out ?? defaultOutputDir(absRepo));
  assertOutsideRepo(outDir, absRepo);

  const siteJsonFlag = parsed.values['site-json'];
  if (siteJsonFlag) {
    assertOutsideRepo(siteJsonFlag, absRepo);
    const resolvedSite = resolvePathFailClosed(siteJsonFlag);
    const resolvedOut = resolvePathFailClosed(outDir);
    for (const reserved of ['index.html', 'snapshot.json', 'feedback-notes.json', 'feedback-notes.lock']) {
      if (resolvedSite === join(resolvedOut, reserved)) {
        throw new Error(`--site-json collides with reserved output file ${join(outDir, reserved)}`);
      }
    }
  }

  const overlay = parsed.values.overlay ? loadOverlay(parsed.values.overlay) : undefined;
  const snapPath = join(outDir, 'snapshot.json');
  const expectedProject = overlay?.projectName?.trim() || basename(absRepo);
  let sinceSnapshot: TrajectorySnapshot | undefined;
  if (parsed.values.since) {
    sinceSnapshot = loadValidatedSnapshot(parsed.values.since, '--since snapshot');
  } else if (!parsed.values['no-since']) {
    sinceSnapshot = loadCompatiblePriorSnapshot(snapPath, expectedProject, tracker);
  }

  const snapshot = await buildSnapshot({
    repoPath: absRepo,
    overlay,
    sinceSnapshot,
    tracker,
    withHistory: !parsed.values['no-history'],
    maxCommits,
  });

  const issues = validateSnapshot(snapshot);
  if (issues.length > 0) {
    throw new Error(`Generated snapshot failed validation: ${issues.slice(0, 5).map((i) => `${i.code}: ${i.message}`).join('; ')}`);
  }

  mkdirSync(outDir, { recursive: true, mode: 0o700 });
  const renderOpts = { overlay, ...(parsed.values['full-html'] ? { compactClosedDays: 0 } : {}) };
  // Disk index.html is ALWAYS clean offline static HTML (feedback disabled when server is not running).
  const staticHtml = renderTrajectoryHtml(snapshot, { ...renderOpts, enableFeedback: false });
  const htmlPath = join(outDir, 'index.html');
  writeFileAtomic(snapPath, JSON.stringify(snapshot), 0o600);
  writeFileAtomic(htmlPath, staticHtml, 0o600);

  if (siteJsonFlag) {
    const siteRecord = toSiteContract(snapshot);
    const absSite = resolve(siteJsonFlag);
    mkdirSync(dirname(absSite), { recursive: true, mode: 0o700 });
    writeFileAtomic(absSite, JSON.stringify(siteRecord, null, 2) + '\n', 0o600);
  }

  const cov = snapshot.coverage;
  const trackerUnavailable = ['absent', 'unreadable', 'not-attempted'].includes(cov.trackerStatus);
  const countSummary = trackerUnavailable
    ? `items unknown (${cov.trackerStatus})`
    : `${snapshot.items.length} items${cov.populationComplete ? '' : ' (partial)'}, ${snapshot.areas.length} areas`;
  process.stdout.write(
    `trajectory: ${snapshot.project.name} [${snapshot.project.tracker}] (${countSummary}, ${cov.withheldFields + cov.withheldTitles} withheld${snapshot.previous ? ', delta since ' + snapshot.previous.slice(0, 10) : ''}) -> ${htmlPath}\n`,
  );

  if (serve) {
    const liveHtml = renderTrajectoryHtml(snapshot, { ...renderOpts, enableFeedback: true });
    const started = await startLocalServer({
      html: liveHtml,
      outDir,
      validIds: new Set(snapshot.items.map((t) => t.id)),
      host,
      port,
    });
    process.stdout.write(`serving: ${started.url}\n`);
    await new Promise<void>((res) => {
      const stop = () => {
        started.server.closeAllConnections?.();
        started.server.close(() => res());
      };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    });
  }
  return 0;
}

export async function runCli(argv: string[]): Promise<number> {
  try {
    return await runCliInner(argv);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`${msg.endsWith('\n') ? msg : msg + '\n'}`);
    return 1;
  }
}
