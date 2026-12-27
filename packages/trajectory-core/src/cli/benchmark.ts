import { performance } from 'node:perf_hooks';
import { gzipSync } from 'node:zlib';
import { assignAreas } from '../core/areas.js';
import { buildDependencyIndex, isBlocked } from '../core/graph.js';
import { renderTrajectoryHtml } from '../core/render.js';
import { toSiteContract } from '../core/site-contract.js';
import {
  compareText,
  dependencyCoverageState,
  isGitUnavailable,
  isTrackerUnavailable,
  TRAJECTORY_SCHEMA,
  type DependencyCoverageState,
  type SourceStatus,
  type TrajectorySnapshot,
  type WorkDetail,
  type WorkItem,
} from '../core/types.js';
import { validateSnapshot } from '../core/validate.js';
import { buildSnapshot, type TrackerMode } from './build.js';
import { computeProjectId } from './paths.js';
import { createScreener } from './screen.js';

export interface BenchmarkRow {
  label: string;
  kind: 'synthetic' | 'real-repo';
  sha: string;
  digest: string;
  trackerStatus: SourceStatus;
  populationComplete: boolean;
  dependencyCoverage: DependencyCoverageState;
  items: number | null;
  liveItems: number | null;
  blockedItems: number | null;
  unlinkedBlocked: number | null;
  cycles: number | null;
  commitsScanned: number | null;
  commitsMatched: number | null;
  itemsWithCommits: number | null;
  withheldCommitSubjects: number | null;
  withheldFields: number;
  withheldTitles: number;
  validationIssues: number;
  /** `true`/`false` when a chain reach assertion ran; `null` when inapplicable (Codex R5-04). */
  reachCheckOk: boolean | null;
  collectionOk: boolean;
  siteEntities: number;
  siteLinks: number;
  htmlBytes: number;
  gzipBytes: number;
  timingsMs: {
    collect: number;
    areas: number;
    graph: number;
    validate: number;
    siteExport: number;
    render: number;
    total: number;
  };
  currentRssMb: number;
  osMaxRssMb: number;
  itemsPerSec: number | null;
  offlineAssetClean: boolean;
  noScriptBreakout: boolean;
}

/**
 * Generate a deterministic synthetic snapshot of `count` items with realistic epics,
 * labels, blocking DAG edges (plus 1 intentional cycle at count >= 20), and 1 withheld field.
 */
export function buildSyntheticSnapshot(count: number, options?: { liveChain?: boolean }): TrajectorySnapshot {
  const baseMs = Date.parse('2026-12-01T00:00:00.000Z');
  const items: WorkItem[] = [];
  const details: Record<string, WorkDetail> = {};

  if (options?.liveChain) {
    for (let i = 0; i < count; i++) {
      const id = `chain-${String(i).padStart(5, '0')}`;
      const created = new Date(baseMs + i * 1000).toISOString();
      items.push({
        id,
        uri: `urn:syn:chain/${id}`,
        name: `Chain node ${i}`,
        kind: 'task',
        nativeKind: 'beads-item',
        status: i === 0 ? 'open' : 'blocked',
        trackerState: i === 0 ? 'open' : 'blocked',
        priority: 2,
        created,
        ready: i === 0,
        requires: i > 0 ? [`chain-${String(i - 1).padStart(5, '0')}`] : [],
        area: 0,
        refs: [],
        tracker: 'fixture',
      });
      details[id] = {
        description: `Chain item ${i}`,
        labels: ['chain'],
        comments: [],
        events: [{ type: 'created', time: created, actor: 'bench-author' }],
      };
    }
    return {
      schema: TRAJECTORY_SCHEMA,
      project: {
        id: computeProjectId({ name: `live-chain-${count}`, tracker: 'fixture' }),
        name: `live-chain-${count}`,
        tracker: 'fixture',
      },
      sha: '0'.repeat(40),
      at: new Date(baseMs + 86_400_000).toISOString(),
      areas: [],
      areaSource: 'auto-derived',
      items,
      details,
      gitrefs: {},
      coverage: {
        trackerStatus: 'read',
        populationComplete: true,
        dependenciesCollected: true,
        gitStatus: 'read',
        totalCommitsScanned: 0,
        commitsMatchingItems: 0,
        itemsWithCommits: 0,
        totalItems: items.length,
        withheldFields: 0,
        withheldTitles: 0,
        unresolvedRequiresCount: 0,
        historyCollected: true,
      },
    };
  }

  const epicCount = Math.max(1, Math.min(8, Math.floor(count / 25)));
  const kinds = ['task', 'feature', 'bug', 'decision'] as const;
  const labelsPool = ['api', 'storage', 'ui', 'perf', 'docs', 'security'];

  for (let e = 0; e < epicCount; e++) {
    const id = `syn-e${e}`;
    const created = new Date(baseMs + e * 3600_000).toISOString();
    items.push({
      id,
      uri: `urn:syn:beads/${id}`,
      name: `Track ${e + 1}: Core capability slice`,
      kind: 'epic',
      nativeKind: 'beads-item',
      status: 'open',
      trackerState: 'open',
      priority: 1 + (e % 2),
      created,
      ready: true,
      requires: [],
      area: 0,
      refs: [],
      tracker: 'fixture',
    });
    details[id] = {
      description: `Synthetic epic ${e + 1} for Trajectory scaling benchmarks.`,
      labels: [labelsPool[e % labelsPool.length]!],
      comments: [],
      events: [{ type: 'created', time: created, actor: 'bench-author' }],
    };
  }

  for (let i = 0; i < count - epicCount; i++) {
    const id = `syn-${i}`;
    const closedFlag = i < Math.floor((count - epicCount) * 0.72);
    const created = new Date(baseMs + (i % 15) * 86_400_000 + (i % 500) * 60_000).toISOString();
    const closed = closedFlag ? new Date(Date.parse(created) + 7_200_000).toISOString() : undefined;
    const status = closedFlag ? 'closed' : i % 11 === 0 ? 'blocked' : i % 17 === 0 ? 'in_progress' : 'open';
    const parent = `syn-e${i % epicCount}`;
    const requires: string[] = [];
    if (!closedFlag && i > epicCount + 2) {
      const prevOpen = `syn-${i - 1}`;
      if (i % 3 === 0) requires.push(prevOpen);
      if (i % 7 === 0) requires.push(`syn-${i - 2}`);
    }
    items.push({
      id,
      uri: `urn:syn:beads/${id}`,
      name: `Work item ${i} (${kinds[i % kinds.length]})`,
      kind: kinds[i % kinds.length]!,
      nativeKind: 'beads-item',
      status,
      trackerState: status,
      priority: 1 + (i % 4),
      created,
      ...(closed ? { closed } : {}),
      ready: !closedFlag && status === 'open' && requires.length === 0,
      parent,
      requires,
      area: 0,
      refs: [],
      tracker: 'fixture',
    });
    details[id] = {
      description: i === 0 ? null : `Details for synthetic work item ${i}.`,
      labels: [labelsPool[i % labelsPool.length]!],
      comments: [],
      events: [
        { type: 'created', time: created, actor: 'bench-author' },
        ...(closed ? [{ type: 'closed', time: closed, actor: 'bench-worker' }] : []),
      ],
    };
  }

  // Add one intentional cycle among live items if large enough to verify cycle safety.
  if (count >= 20) {
    const liveIds = items.filter((t) => !t.closed && t.kind !== 'epic').slice(0, 2).map((t) => t.id);
    if (liveIds.length === 2) {
      const a = items.find((t) => t.id === liveIds[0])!;
      const b = items.find((t) => t.id === liveIds[1])!;
      a.requires.push(b.id);
      b.requires.push(a.id);
    }
  }

  return {
    schema: TRAJECTORY_SCHEMA,
    project: {
      id: computeProjectId({ name: `synthetic-${count}`, tracker: 'fixture' }),
      name: `synthetic-${count}`,
      tracker: 'fixture',
    },
    sha: '0'.repeat(40),
    at: new Date(baseMs + 16 * 86_400_000).toISOString(),
    areas: [],
    areaSource: 'auto-derived',
    items: items.sort((a, b) => compareText(a.id, b.id)),
    details,
    gitrefs: {},
    coverage: {
      trackerStatus: 'read',
      populationComplete: true,
      dependenciesCollected: true,
      gitStatus: 'read',
      totalCommitsScanned: 0,
      commitsMatchingItems: 0,
      itemsWithCommits: 0,
      totalItems: items.length,
      withheldFields: count > epicCount ? 1 : 0,
      withheldTitles: 0,
      unresolvedRequiresCount: 0,
      historyCollected: true,
    },
  };
}

export function benchmarkRowPassed(row: BenchmarkRow): boolean {
  return (
    row.collectionOk &&
    row.validationIssues === 0 &&
    row.reachCheckOk !== false &&
    row.offlineAssetClean &&
    row.noScriptBreakout
  );
}

export function measureSnapshot(
  rawLabel: string,
  kind: 'synthetic' | 'real-repo',
  snapshot: TrajectorySnapshot,
  collectMs: number,
  precomputedAreasMs?: number,
  expectedChainLength?: number,
  requestedTracker: TrackerMode = 'auto',
): BenchmarkRow {
  const screener = createScreener();
  const screenedLabel = screener.short(rawLabel);
  const label = typeof screenedLabel === 'string' && screenedLabel.length > 0 ? screenedLabel : 'repo-label-withheld';

  let areasMs = precomputedAreasMs ?? 0;
  if (precomputedAreasMs === undefined) {
    const tAreas0 = performance.now();
    const { areas, areaSource } = assignAreas(snapshot.items, snapshot.details);
    snapshot.areas = areas;
    snapshot.areaSource = areaSource;
    areasMs = performance.now() - tAreas0;
  }

  const tGraph0 = performance.now();
  const index = buildDependencyIndex(snapshot.items);
  const graphMs = performance.now() - tGraph0;

  let reachCheckOk: boolean | null = null;
  if (expectedChainLength && expectedChainLength > 0) {
    const first = `chain-${String(0).padStart(5, '0')}`;
    const mid = `chain-${String(Math.floor(expectedChainLength / 2)).padStart(5, '0')}`;
    const last = `chain-${String(expectedChainLength - 1).padStart(5, '0')}`;
    reachCheckOk =
      index.reachCountById.get(first) === expectedChainLength - 1 &&
      index.reachCountById.get(mid) === expectedChainLength - 1 - Math.floor(expectedChainLength / 2) &&
      index.reachCountById.get(last) === 0;
  }

  const tVal0 = performance.now();
  const issues = validateSnapshot(snapshot);
  const validateMs = performance.now() - tVal0;

  const tSite0 = performance.now();
  const site = toSiteContract(snapshot);
  const siteExportMs = performance.now() - tSite0;

  const tRender0 = performance.now();
  const html = renderTrajectoryHtml(snapshot, { enableFeedback: false });
  const renderMs = performance.now() - tRender0;

  const htmlBuf = Buffer.from(html, 'utf8');
  const gzipBuf = gzipSync(htmlBuf);
  const totalMs = collectMs + areasMs + graphMs + validateMs + siteExportMs + renderMs;
  const currentRssMb = Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10;
  const osMaxRssMb = Math.round((process.resourceUsage().maxRSS / 1024) * 10) / 10;

  const scriptCount = (html.match(/<\/script>/gi) ?? []).length;
  const withoutData = html.replace(/<script id="trajectory-data"[\s\S]*?<\/script>/i, '');
  const hasExternalAsset = /(?:src|href)=["'](?:https?:)?\/\/|url\(["']?(?:https?:)?\/\//i.test(withoutData);

  // Disclose collection status honestly matching BENCHMARK.md: tracker runs require verified complete population
  // (plus complete blocking dependencies for Beads); source-data ambiguity like multi-parent items stays visible as `partial (yes)`.
  const trackerUnavailable = isTrackerUnavailable(snapshot.coverage.trackerStatus);
  const gitUnavailable = isGitUnavailable(snapshot.coverage.gitStatus);
  const depCoverage = dependencyCoverageState(snapshot.project.tracker, snapshot.coverage);
  const collectionOk =
    requestedTracker === 'git-only'
      ? !gitUnavailable
      : !trackerUnavailable &&
        snapshot.coverage.populationComplete &&
        (snapshot.project.tracker !== 'beads' || snapshot.coverage.dependenciesCollected);

  return {
    label,
    kind,
    sha: snapshot.sha ? snapshot.sha.slice(0, 12) : 'none',
    digest: snapshot.digest ? snapshot.digest.slice(0, 12) : 'synthetic',
    trackerStatus: snapshot.coverage.trackerStatus,
    populationComplete: snapshot.coverage.populationComplete,
    dependencyCoverage: depCoverage,
    items: trackerUnavailable ? null : snapshot.items.length,
    liveItems: trackerUnavailable ? null : index.live.length,
    blockedItems: trackerUnavailable ? null : index.live.filter((t) => isBlocked(t, index)).length,
    unlinkedBlocked: trackerUnavailable ? null : index.unlinkedBlocked.length,
    cycles: trackerUnavailable || depCoverage === 'unsupported' ? null : index.cycleCount,
    commitsScanned: gitUnavailable ? null : snapshot.coverage.totalCommitsScanned,
    commitsMatched: trackerUnavailable || gitUnavailable ? null : snapshot.coverage.commitsMatchingItems,
    itemsWithCommits: trackerUnavailable || gitUnavailable ? null : snapshot.coverage.itemsWithCommits,
    withheldCommitSubjects: trackerUnavailable || gitUnavailable ? null : (snapshot.coverage.withheldCommitSubjects ?? 0),
    withheldFields: snapshot.coverage.withheldFields,
    withheldTitles: snapshot.coverage.withheldTitles,
    validationIssues: issues.length,
    reachCheckOk,
    collectionOk,
    siteEntities: site.entities.length,
    siteLinks: site.links.length,
    htmlBytes: htmlBuf.length,
    gzipBytes: gzipBuf.length,
    timingsMs: {
      collect: round2(collectMs),
      areas: round2(areasMs),
      graph: round2(graphMs),
      validate: round2(validateMs),
      siteExport: round2(siteExportMs),
      render: round2(renderMs),
      total: round2(totalMs),
    },
    currentRssMb,
    osMaxRssMb,
    itemsPerSec: trackerUnavailable ? null : (totalMs > 0 ? Math.round((snapshot.items.length / (totalMs / 1000)) * 10) / 10 : 0),
    offlineAssetClean: !hasExternalAsset,
    noScriptBreakout: scriptCount === 2,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function benchmarkSynthetic(sizes: number[] = [100, 1000, 5000]): Promise<BenchmarkRow[]> {
  const rows = sizes.map((size) => measureSnapshot(`synthetic-${size}`, 'synthetic', buildSyntheticSnapshot(size), 0));
  if (sizes.includes(5000)) {
    rows.push(measureSnapshot('live-chain-4000', 'synthetic', buildSyntheticSnapshot(4000, { liveChain: true }), 0, undefined, 4000));
  }
  return rows;
}

export async function benchmarkRepo(
  repoPath: string,
  label: string,
  options?: { maxCommits?: number; withHistory?: boolean; tracker?: TrackerMode },
): Promise<BenchmarkRow> {
  let collectMs = 0;
  let areasMs = 0;
  const tracker = options?.tracker ?? 'auto';
  const snapshot = await buildSnapshot({
    repoPath,
    projectName: label,
    tracker,
    maxCommits: options?.maxCommits ?? 10_000,
    withHistory: options?.withHistory ?? false,
    onTimings: (t) => {
      collectMs = t.collectMs;
      areasMs = t.areasMs;
    },
  });
  return measureSnapshot(snapshot.project.name, 'real-repo', snapshot, collectMs, areasMs, undefined, tracker);
}

export function formatBenchmarkMarkdown(rows: BenchmarkRow[], generatedAt: string): string {
  const lines = [
    '# Trajectory Core CLI — Benchmark Report',
    '',
    `[Observed] Generated at \`${generatedAt}\` on Node \`${process.version}\`. Read-only collection (` +
      'metadata mode without per-item `bd history` loops unless requested). `OS MaxRSS` is true process high-water mark (`process.resourceUsage().maxRSS`, cumulative across rows in one process); `Cycles` counts DFS back-edges (`Unknown` when structured dependencies are unsupported; `N (partial)` on partial dependency coverage); `Blocked` distinguishes `N marked` (tracker/label-marked only when structured dependencies are unsupported) and `partial` from comprehensive blocking counts; `Stage Total` sums collect + areas + graph + validate + siteExport + render (each export/render stage builds a fresh DependencyIndex from its input); sizes are KiB (`bytes / 1024`); `Checks` requires collection success, 0 validation issues, exact chain reach assertions on chain fixtures (inapplicable elsewhere), 0 external static asset URLs, and 2 `</script>` tags.',
    '',
    '| Subject | Kind | Tracker (complete) | Rev / Digest | Items | Live | Blocked (unlinked) | Cycles | Commits (matched / items / withheld) | Withheld (fields+titles) | Collect ms | Graph ms | Render ms | Stage Total ms | HTML KiB | Gzip KiB | Cur/Max RSS MiB | Checks |',
    '|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|',
  ];
  const fmtOrUnknown = (n: number | null): string => (n === null ? 'Unknown' : String(n));
  for (const r of rows) {
    const ok = benchmarkRowPassed(r);
    const blockedCell =
      r.blockedItems === null
        ? 'Unknown'
        : r.dependencyCoverage === 'unsupported'
          ? `${r.blockedItems} marked`
          : r.dependencyCoverage === 'partial'
            ? `${r.blockedItems} (${r.unlinkedBlocked ?? 0}; partial)`
            : `${r.blockedItems} (${r.unlinkedBlocked ?? 0})`;
    const cyclesCell =
      r.cycles === null
        ? 'Unknown'
        : r.dependencyCoverage === 'partial'
          ? `${r.cycles} (partial)`
          : String(r.cycles);
    const commitsCell =
      r.commitsScanned === null
        ? 'Unknown'
        : r.commitsMatched === null || r.itemsWithCommits === null || r.withheldCommitSubjects === null
          ? `${r.commitsScanned} (Unknown)`
          : `${r.commitsScanned} (${r.commitsMatched} / ${r.itemsWithCommits} / ${r.withheldCommitSubjects})`;
    lines.push(
      `| ${r.label} | ${r.kind} | ${r.trackerStatus} (${r.populationComplete ? 'yes' : 'no'}) | \`${r.sha}\` / \`${r.digest}\` | ${fmtOrUnknown(r.items)} | ${fmtOrUnknown(r.liveItems)} | ${blockedCell} | ${cyclesCell} | ${commitsCell} | ${r.withheldFields + r.withheldTitles} (${r.withheldFields}+${r.withheldTitles}) | ${r.timingsMs.collect} | ${r.timingsMs.graph} | ${r.timingsMs.render} | ${r.timingsMs.total} | ${(r.htmlBytes / 1024).toFixed(1)} | ${(r.gzipBytes / 1024).toFixed(1)} | ${r.currentRssMb}/${r.osMaxRssMb} | ${ok ? 'PASS' : 'FAIL'} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}
