import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { assignAreas } from '../core/areas.js';
import { renderTrajectoryHtml } from '../core/render.js';
import { toSiteContract } from '../core/site-contract.js';
import { TRAJECTORY_SCHEMA, type EditorialOverlay, type TrajectorySnapshot } from '../core/types.js';
import { validateSnapshot } from '../core/validate.js';
import { benchmarkRepo, benchmarkSynthetic, formatBenchmarkMarkdown, type BenchmarkRow } from './benchmark.js';
import { collectBeads, type BeadsCollectionOptions } from './collect-beads.js';
import { collectGit } from './collect-git.js';
import { assertOutsideRepo, defaultOutputDir } from './paths.js';
import { createScreener } from './screen.js';
import { startLocalServer, writeFileAtomic } from './serve.js';

export interface BuildSnapshotOptions {
  repoPath: string;
  projectName?: string;
  overlay?: EditorialOverlay;
  sinceSnapshot?: TrajectorySnapshot;
  withHistory?: boolean;
  maxHistoryItems?: number;
  maxCommits?: number;
  asOfIso?: string;
  fixture?: BeadsCollectionOptions['fixture'];
}

export async function buildSnapshot(options: BuildSnapshotOptions): Promise<TrajectorySnapshot> {
  const repoPath = resolve(options.repoPath);
  const screener = createScreener();
  const beads = await collectBeads(repoPath, screener, {
    withHistory: options.withHistory,
    maxHistoryItems: options.maxHistoryItems,
    asOfIso: options.asOfIso,
    fixture: options.fixture,
  });
  const itemIds = new Set(beads.items.map((t) => t.id));
  const git = await collectGit(repoPath, itemIds, beads.idPrefixes, screener, {
    maxCommits: options.maxCommits,
  });

  if (git.repoUrl) {
    for (const item of beads.items) {
      item.uri = `${git.repoUrl}/beads/${encodeURIComponent(item.id)}`;
    }
  }
  for (const item of beads.items) {
    item.refs = git.refsByItemId.get(item.id) ?? [];
  }

  let previous: string | undefined;
  let priorHead: string | undefined;
  if (options.sinceSnapshot) {
    previous = options.sinceSnapshot.at;
    priorHead = options.sinceSnapshot.sha || undefined;
    const oldStatus = new Map(options.sinceSnapshot.items.map((t) => [t.id, t.status]));
    for (const item of beads.items) {
      const prevSt = oldStatus.get(item.id);
      if (prevSt) item.old = prevSt;
    }
  }

  const { areas, areaSource } = assignAreas(beads.items, beads.details, options.overlay?.areas);
  const at = options.asOfIso ?? new Date().toISOString();
  const name = options.overlay?.projectName?.trim() || options.projectName?.trim() || basename(repoPath);

  const sortedDetails = Object.fromEntries(beads.items.map((item) => [item.id, beads.details[item.id]!]));
  const canonical = JSON.stringify({
    sha: git.sha,
    areas,
    items: beads.items,
    details: sortedDetails,
    gitrefs: git.gitrefs,
  });
  const digest = createHash('sha256').update(canonical).digest('hex');

  return {
    schema: TRAJECTORY_SCHEMA,
    project: {
      name,
      repoUrl: git.repoUrl,
      idPrefixes: beads.idPrefixes,
      tracker: beads.tracker,
    },
    sha: git.sha,
    at,
    ...(previous ? { previous } : {}),
    ...(priorHead ? { priorHead } : {}),
    digest,
    areas,
    areaSource,
    items: beads.items,
    details: sortedDetails,
    gitrefs: git.gitrefs,
    lost: beads.lost,
    coverage: {
      totalCommitsScanned: git.totalCommitsScanned,
      commitsMatchingItems: beads.items.filter((t) => t.refs.length > 0).length,
      totalItems: beads.items.length,
      withheldFields: screener.counts.withheldFields,
      withheldTitles: screener.counts.withheldTitles,
      reconstructedItems: beads.reconstructedItems,
      missingHistoryItems: beads.lost.length,
      historyCollected: beads.historyCollected,
      effortReported: false,
      usageReported: false,
    },
  };
}

function usage(): string {
  return [
    'Usage:',
    '  trajectory <repo-path> [options]',
    '  trajectory validate <snapshot.json>',
    '  trajectory export-site <snapshot.json> --out <trajectory.json>',
    '  trajectory benchmark [--synthetic] [--repos <dir1,dir2>] [--max-commits <n>] [--out <file.md|.json>]',
    '',
    'Options:',
    '  --out <dir>            Output directory (default: XDG state dir outside target repo)',
    '  --since <snapshot>     Previous snapshot.json for Change review window math',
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

export async function runCli(argv: string[]): Promise<number> {
  const args = argv.slice();
  if (args.length === 0 || hasFlag(args, '--help') || hasFlag(args, '-h')) {
    process.stdout.write(usage());
    return 0;
  }

  const cmd = args[0]!;

  if (cmd === 'validate') {
    const file = args[1];
    if (!file) {
      process.stderr.write('Expected snapshot.json path\n');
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
    const file = args[1];
    const out = takeFlag(args, '--out');
    if (!file || !out) {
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
    writeFileAtomic(out, JSON.stringify(record, null, 2) + '\n', 0o600);
    process.stdout.write(`exported: ${record.entities.length} entities, ${record.links.length} links -> ${out}\n`);
    return 0;
  }

  if (cmd === 'benchmark') {
    args.shift();
    const runSynthetic = hasFlag(args, '--synthetic');
    const reposArg = takeFlag(args, '--repos');
    const maxCommitsStr = takeFlag(args, '--max-commits');
    const outFile = takeFlag(args, '--out');
    if (args.length > 0) {
      process.stderr.write(`Unknown benchmark argument(s): ${args.join(' ')}\n`);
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
      rows.push(await benchmarkRepo(abs, basename(abs), { maxCommits, withHistory: false }));
    }
    const now = new Date().toISOString();
    const report = outFile?.endsWith('.json')
      ? JSON.stringify({ generatedAt: now, node: process.version, rows }, null, 2) + '\n'
      : formatBenchmarkMarkdown(rows, now);
    if (outFile) {
      writeFileAtomic(outFile, report, 0o644);
      process.stdout.write(`benchmark report written -> ${outFile}\n`);
    } else {
      process.stdout.write(report);
    }
    const failed = rows.filter((r) => r.validationIssues > 0 || !r.offlineClean || !r.noScriptBreakout);
    return failed.length > 0 ? 1 : 0;
  }

  // Default one-shot mode: trajectory <repo-path> [options]
  const outFlag = takeFlag(args, '--out');
  const sinceFlag = takeFlag(args, '--since');
  const overlayFlag = takeFlag(args, '--overlay');
  const siteJsonFlag = takeFlag(args, '--site-json');
  const maxCommitsFlag = takeFlag(args, '--max-commits');
  const hostFlag = takeFlag(args, '--host');
  const portFlag = takeFlag(args, '--port');
  const noHistory = hasFlag(args, '--no-history');
  const fullHtml = hasFlag(args, '--full-html');
  const serve = hasFlag(args, '--serve');
  const repoPath = args.shift();

  if (args.length > 0) {
    process.stderr.write(`Unknown argument(s): ${args.join(' ')}\n`);
    return 1;
  }
  if (!repoPath || repoPath.startsWith('-')) {
    process.stderr.write(usage());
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
  const sinceSnapshot = sinceFlag ? (JSON.parse(readFileSync(sinceFlag, 'utf8')) as TrajectorySnapshot) : undefined;
  const snapshot = await buildSnapshot({
    repoPath: absRepo,
    overlay,
    sinceSnapshot,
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
  const snapPath = join(outDir, 'snapshot.json');
  writeFileAtomic(snapPath, JSON.stringify(snapshot), 0o600);
  writeFileAtomic(htmlPath, html, 0o600);

  if (siteJsonFlag) {
    const siteRecord = toSiteContract(snapshot);
    writeFileAtomic(resolve(siteJsonFlag), JSON.stringify(siteRecord, null, 2) + '\n', 0o600);
  }

  process.stdout.write(
    `trajectory: ${snapshot.project.name} (${snapshot.items.length} items, ${snapshot.areas.length} areas, ${snapshot.coverage.withheldFields + snapshot.coverage.withheldTitles} withheld) -> ${htmlPath}\n`,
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
