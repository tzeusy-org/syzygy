import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { isClosed } from '../core/graph.js';
import { renderTrajectoryHtml } from '../core/render.js';
import { toSiteContract } from '../core/site-contract.js';
import type { EditorialOverlay, TrajectorySnapshot } from '../core/types.js';
import { validateSnapshot } from '../core/validate.js';
import { benchmarkRepo, benchmarkSynthetic, formatBenchmarkMarkdown, type BenchmarkRow } from './benchmark.js';
import { buildSnapshot, type BuildSnapshotOptions, type TrackerMode } from './build.js';
import { exportProfile02 } from './export-v02.js';
import { assertOutsideRepo, defaultOutputDir, trajectoryStateRoot } from './paths.js';
import { startLocalServer, writeFileAtomic } from './serve.js';

export { buildSnapshot, type BuildSnapshotOptions, type TrackerMode };

const VALID_TRACKERS = new Set<TrackerMode>(['auto', 'beads', 'github', 'git-only']);

function usage(): string {
  return [
    'Usage:',
    '  trajectory <repo-path> [options]          Generate offline Trajectory site + snapshot.json',
    '  trajectory open <repo-path> [options]     Generate and serve on local loopback/tailnet',
    '  trajectory status <repo-path> [--out dir] Show summary of latest generated snapshot',
    '  trajectory list                           List generated Trajectory sites in XDG state dir',
    '  trajectory validate <snapshot.json>       Validate snapshot schema and graph invariants',
    '  trajectory export-site <snapshot.json> --out <trajectory.json>',
    '  trajectory export-v02 <snapshot.json> --out <dir> [--max-items <n>]',
    '  trajectory benchmark [--synthetic] [--repos <dir1,dir2>] [--tracker <mode>] [--max-commits <n>] [--out <file>]',
    '',
    'Options:',
    '  --out <dir>            Output directory (default: XDG state dir outside target repo)',
    '  --tracker <mode>       auto | beads | github | git-only (default: auto)',
    '  --since <snapshot>     Explicit prior snapshot.json for Change review deltas',
    '  --no-since             Disable automatic delta loading from prior output snapshot.json',
    '  --overlay <file>       Editorial overlay JSON (bets, guidance, area rules, capability labels)',
    '  --site-json <file>     Also write site-contract v1 trajectory.json',
    '  --no-history           Skip per-item bd history/comments loops for faster cold runs',
    '  --full-html            Embed full prose for old closed items instead of compacting (>30d)',
    '  --max-commits <n>      Max commits to scan (default: 10000)',
    '  --serve                Start SEC-1 local preview server with advisory /feedback API',
    '  --host <ip>            Bind host for --serve (loopback or 100.64.0.0/10 only)',
    '  --port <n>             Bind port for --serve (default: 0 ephemeral)',
    '',
  ].join('\n');
}

function takeFlag(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx < 0) return undefined;
  const val = args[idx + 1];
  if (val === undefined) throw new Error(`Missing value for ${flag}`);
  args.splice(idx, 2);
  return val;
}

function hasFlag(args: string[], flag: string): boolean {
  const idx = args.indexOf(flag);
  if (idx < 0) return false;
  args.splice(idx, 1);
  return true;
}

function parseTrackerMode(raw: string | undefined): TrackerMode {
  if (raw === undefined) return 'auto';
  if (!VALID_TRACKERS.has(raw as TrackerMode)) {
    throw new Error(`Invalid --tracker value "${raw}". Expected one of: auto, beads, github, git-only`);
  }
  return raw as TrackerMode;
}

function loadPriorSnapshotSafe(path: string): TrajectorySnapshot | undefined {
  if (!existsSync(path)) return undefined;
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as TrajectorySnapshot;
    const issues = validateSnapshot(parsed);
    if (issues.length > 0) {
      process.stderr.write(`warning: ignoring invalid prior snapshot ${path} (${issues[0]!.code})\n`);
      return undefined;
    }
    return parsed;
  } catch {
    process.stderr.write(`warning: ignoring unreadable prior snapshot ${path}\n`);
    return undefined;
  }
}

export async function runCli(argv: string[]): Promise<number> {
  const args = argv.slice();
  if (args.length === 0 || hasFlag(args, '--help') || hasFlag(args, '-h')) {
    process.stdout.write(usage());
    return 0;
  }

  const cmd = args[0]!;

  if (cmd === 'validate') {
    args.shift();
    const file = args.shift();
    if (!file || args.length > 0) {
      process.stderr.write('Usage: trajectory validate <snapshot.json>\n');
      return 1;
    }
    const snapshot = JSON.parse(readFileSync(file, 'utf8')) as TrajectorySnapshot;
    const issues = validateSnapshot(snapshot);
    if (issues.length > 0) {
      for (const issue of issues) process.stderr.write(`${issue.code}: ${issue.message}\n`);
      return 1;
    }
    process.stdout.write(`valid: ${snapshot.items.length} items, ${snapshot.areas.length} areas\n`);
    return 0;
  }

  if (cmd === 'export-site') {
    args.shift();
    const out = takeFlag(args, '--out');
    const file = args.shift();
    if (!file || !out || args.length > 0) {
      process.stderr.write('Usage: trajectory export-site <snapshot.json> --out <trajectory.json>\n');
      return 1;
    }
    const snapshot = JSON.parse(readFileSync(file, 'utf8')) as TrajectorySnapshot;
    const issues = validateSnapshot(snapshot);
    if (issues.length > 0) {
      for (const issue of issues) process.stderr.write(`${issue.code}: ${issue.message}\n`);
      return 1;
    }
    const record = toSiteContract(snapshot);
    const absOut = resolve(out);
    mkdirSync(dirname(absOut), { recursive: true, mode: 0o700 });
    writeFileAtomic(absOut, JSON.stringify(record, null, 2) + '\n', 0o600);
    process.stdout.write(`exported: ${record.entities.length} entities, ${record.links.length} links -> ${absOut}\n`);
    return 0;
  }

  if (cmd === 'export-v02') {
    args.shift();
    const outDir = takeFlag(args, '--out');
    const maxItemsStr = takeFlag(args, '--max-items');
    const file = args.shift();
    if (!file || !outDir || args.length > 0) {
      process.stderr.write('Usage: trajectory export-v02 <snapshot.json> --out <dir> [--max-items <n>]\n');
      return 1;
    }
    const maxItems = maxItemsStr !== undefined ? Number(maxItemsStr) : 50;
    if (!Number.isInteger(maxItems) || maxItems < 1 || maxItems > 65) {
      process.stderr.write(`Invalid --max-items value: ${String(maxItemsStr)} (expected integer 1..65)\n`);
      return 1;
    }
    const snapshot = JSON.parse(readFileSync(file, 'utf8')) as TrajectorySnapshot;
    const issues = validateSnapshot(snapshot);
    if (issues.length > 0) {
      for (const issue of issues) process.stderr.write(`${issue.code}: ${issue.message}\n`);
      return 1;
    }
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
    args.shift();
    const outFlag = takeFlag(args, '--out');
    const repoPath = args.shift();
    if (!repoPath || args.length > 0) {
      process.stderr.write('Usage: trajectory status <repo-path> [--out <dir>]\n');
      return 1;
    }
    const outDir = resolve(outFlag ?? defaultOutputDir(resolve(repoPath)));
    const snapPath = join(outDir, 'snapshot.json');
    if (!existsSync(snapPath)) {
      process.stderr.write(`No Trajectory snapshot found at ${snapPath}\n`);
      return 1;
    }
    const snap = JSON.parse(readFileSync(snapPath, 'utf8')) as TrajectorySnapshot;
    const openCount = snap.items.filter((t) => !isClosed(t)).length;
    const blockedCount = snap.items.filter((t) => !isClosed(t) && t.status === 'blocked').length;
    process.stdout.write(
      [
        `project:  ${snap.project.name} (${snap.project.tracker})`,
        `captured: ${snap.at}${snap.previous ? ` (since ${snap.previous})` : ''}`,
        `head:     ${snap.sha || 'none'}`,
        `items:    ${snap.items.length} total (${openCount} open, ${blockedCount} blocked)`,
        `withheld: ${snap.coverage.withheldTitles} titles, ${snap.coverage.withheldFields} fields`,
        `digest:   ${snap.digest ?? 'none'}`,
        `html:     ${join(outDir, 'index.html')}`,
      ].join('\n') + '\n',
    );
    return 0;
  }

  if (cmd === 'list') {
    args.shift();
    if (args.length > 0) {
      process.stderr.write(`Unknown list argument(s): ${args.join(' ')}\n`);
      return 1;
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
        const snap = JSON.parse(readFileSync(snapPath, 'utf8')) as TrajectorySnapshot;
        const openCount = Array.isArray(snap.items) ? snap.items.filter((t) => !isClosed(t)).length : 0;
        rows.push(
          `${snap.project?.name ?? entry.name}\t${snap.project?.tracker ?? 'unknown'}\t${snap.items?.length ?? 0} items (${openCount} open)\t${snap.at ?? ''}\t${dir}`,
        );
      } catch {
        rows.push(`${entry.name}\tunreadable\t-\t-\t${dir}`);
      }
    }
    if (rows.length === 0) {
      process.stdout.write(`No Trajectory sites found in ${root}\n`);
    } else {
      process.stdout.write(rows.join('\n') + '\n');
    }
    return 0;
  }

  if (cmd === 'benchmark') {
    args.shift();
    const runSynthetic = hasFlag(args, '--synthetic');
    const reposArg = takeFlag(args, '--repos');
    const trackerArg = takeFlag(args, '--tracker');
    const maxCommitsStr = takeFlag(args, '--max-commits');
    const outFile = takeFlag(args, '--out');
    if (args.length > 0) {
      process.stderr.write(`Unknown benchmark argument(s): ${args.join(' ')}\n`);
      return 1;
    }
    let tracker: TrackerMode;
    try {
      tracker = parseTrackerMode(trackerArg);
    } catch (err) {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      return 1;
    }
    const maxCommits = maxCommitsStr !== undefined ? Number(maxCommitsStr) : 10_000;
    if (!Number.isInteger(maxCommits) || maxCommits < 1) {
      process.stderr.write(`Invalid --max-commits value: ${String(maxCommitsStr)}\n`);
      return 1;
    }
    const repoPaths = reposArg ? reposArg.split(',').map((s) => s.trim()).filter(Boolean).map((s) => resolve(s)) : [];
    if (outFile) {
      for (const r of repoPaths) assertOutsideRepo(outFile, r);
    }
    const rows: BenchmarkRow[] = [];
    if (runSynthetic || repoPaths.length === 0) {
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
    const failed = rows.filter((r) => r.validationIssues > 0 || !r.offlineClean || !r.noScriptBreakout);
    return failed.length > 0 ? 1 : 0;
  }

  // Default one-shot mode (`trajectory <repo-path>`) and `trajectory open <repo-path>`
  const openMode = cmd === 'open';
  if (openMode) args.shift();

  const outFlag = takeFlag(args, '--out');
  const trackerFlag = takeFlag(args, '--tracker');
  const sinceFlag = takeFlag(args, '--since');
  const noSince = hasFlag(args, '--no-since');
  const overlayFlag = takeFlag(args, '--overlay');
  const siteJsonFlag = takeFlag(args, '--site-json');
  const maxCommitsFlag = takeFlag(args, '--max-commits');
  const hostFlag = takeFlag(args, '--host');
  const portFlag = takeFlag(args, '--port');
  const noHistory = hasFlag(args, '--no-history');
  const fullHtml = hasFlag(args, '--full-html');
  const serve = openMode || hasFlag(args, '--serve');
  const repoPath = args.shift();

  if (args.length > 0) {
    process.stderr.write(`Unknown argument(s): ${args.join(' ')}\n`);
    return 1;
  }
  if (!repoPath || repoPath.startsWith('-')) {
    process.stderr.write(usage());
    return 1;
  }
  let tracker: TrackerMode;
  try {
    tracker = parseTrackerMode(trackerFlag);
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    return 1;
  }
  const maxCommits = maxCommitsFlag !== undefined ? Number(maxCommitsFlag) : 10_000;
  if (!Number.isInteger(maxCommits) || maxCommits < 1) {
    process.stderr.write(`Invalid --max-commits value: ${String(maxCommitsFlag)}\n`);
    return 1;
  }
  const port = portFlag !== undefined ? Number(portFlag) : 0;
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    process.stderr.write(`Invalid --port value: ${String(portFlag)}\n`);
    return 1;
  }
  const absRepo = resolve(repoPath);
  if (!existsSync(absRepo)) {
    process.stderr.write(`Target path does not exist: ${absRepo}\n`);
    return 1;
  }
  const outDir = resolve(outFlag ?? defaultOutputDir(absRepo));
  assertOutsideRepo(outDir, absRepo);
  if (siteJsonFlag) assertOutsideRepo(siteJsonFlag, absRepo);

  const overlay = overlayFlag ? (JSON.parse(readFileSync(overlayFlag, 'utf8')) as EditorialOverlay) : undefined;
  const snapPath = join(outDir, 'snapshot.json');
  let sinceSnapshot: TrajectorySnapshot | undefined;
  if (sinceFlag) {
    sinceSnapshot = JSON.parse(readFileSync(sinceFlag, 'utf8')) as TrajectorySnapshot;
    const sinceIssues = validateSnapshot(sinceSnapshot);
    if (sinceIssues.length > 0) {
      for (const issue of sinceIssues) process.stderr.write(`--since ${issue.code}: ${issue.message}\n`);
      return 1;
    }
  } else if (!noSince) {
    sinceSnapshot = loadPriorSnapshotSafe(snapPath);
  }

  const snapshot = await buildSnapshot({
    repoPath: absRepo,
    overlay,
    sinceSnapshot,
    tracker,
    withHistory: !noHistory,
    maxCommits,
  });

  const issues = validateSnapshot(snapshot);
  if (issues.length > 0) {
    for (const issue of issues) process.stderr.write(`${issue.code}: ${issue.message}\n`);
    return 1;
  }

  mkdirSync(outDir, { recursive: true, mode: 0o700 });
  const html = renderTrajectoryHtml(snapshot, { overlay, enableFeedback: serve, ...(fullHtml ? { compactClosedDays: 0 } : {}) });
  const htmlPath = join(outDir, 'index.html');
  writeFileAtomic(snapPath, JSON.stringify(snapshot), 0o600);
  writeFileAtomic(htmlPath, html, 0o600);

  if (siteJsonFlag) {
    const siteRecord = toSiteContract(snapshot);
    const absSite = resolve(siteJsonFlag);
    mkdirSync(dirname(absSite), { recursive: true, mode: 0o700 });
    writeFileAtomic(absSite, JSON.stringify(siteRecord, null, 2) + '\n', 0o600);
  }

  process.stdout.write(
    `trajectory: ${snapshot.project.name} [${snapshot.project.tracker}] (${snapshot.items.length} items, ${snapshot.areas.length} areas, ${snapshot.coverage.withheldFields + snapshot.coverage.withheldTitles} withheld${snapshot.previous ? ', delta since ' + snapshot.previous.slice(0, 10) : ''}) -> ${htmlPath}\n`,
  );

  if (serve) {
    const started = await startLocalServer({
      html,
      outDir,
      validIds: new Set(snapshot.items.map((t) => t.id)),
      host: hostFlag ?? '127.0.0.1',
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
