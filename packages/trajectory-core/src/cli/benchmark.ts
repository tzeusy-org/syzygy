import { performance } from 'node:perf_hooks';
import { gzipSync } from 'node:zlib';
import { assignAreas } from '../core/areas.js';
import { buildDependencyIndex } from '../core/graph.js';
import { renderTrajectoryHtml } from '../core/render.js';
import { toSiteContract } from '../core/site-contract.js';
import { compareText, TRAJECTORY_SCHEMA, type TrajectorySnapshot, type WorkDetail, type WorkItem } from '../core/types.js';
import { validateSnapshot } from '../core/validate.js';
import { buildSnapshot, type TrackerMode } from './build.js';

export interface BenchmarkRow {
  label: string;
  kind: 'synthetic' | 'real-repo';
  items: number;
  liveItems: number;
  blockedItems: number;
  unlinkedBlocked: number;
  cycles: number;
  commitsScanned: number;
  commitsMatched: number;
  itemsWithCommits: number;
  withheldFields: number;
  withheldTitles: number;
  validationIssues: number;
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
  itemsPerSec: number;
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
        nativeKind: 'task',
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
      project: { name: `live-chain-${count}`, idPrefixes: ['chain-'], tracker: 'fixture' },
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
      nativeKind: 'epic',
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
      nativeKind: kinds[i % kinds.length]!,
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
    project: { name: `synthetic-${count}`, idPrefixes: ['syn-'], tracker: 'fixture' },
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

function measureSnapshot(
  label: string,
  kind: 'synthetic' | 'real-repo',
  snapshot: TrajectorySnapshot,
  collectMs: number,
  precomputedAreasMs?: number,
): BenchmarkRow {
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
  // On Linux, resourceUsage().maxRSS is in kilobytes (true OS process high-water mark).
  const osMaxRssMb = Math.round((process.resourceUsage().maxRSS / 1024) * 10) / 10;

  const scriptCount = (html.match(/<\/script>/gi) ?? []).length;
  // Strip ONLY the embedded JSON data payload; scan static HTML, CSS, AND client JS for external asset URLs.
  const withoutData = html.replace(/<script id="trajectory-data"[\s\S]*?<\/script>/i, '');
  const hasExternalAsset = /(?:src|href)=["'](?:https?:)?\/\/|url\(["']?(?:https?:)?\/\//i.test(withoutData);

  return {
    label,
    kind,
    items: snapshot.items.length,
    liveItems: index.live.length,
    blockedItems: index.live.filter((t) => t.status === 'blocked').length,
    unlinkedBlocked: index.unlinkedBlocked.length,
    cycles: index.cycleCount,
    commitsScanned: snapshot.coverage.totalCommitsScanned,
    commitsMatched: snapshot.coverage.commitsMatchingItems,
    itemsWithCommits: snapshot.coverage.itemsWithCommits,
    withheldFields: snapshot.coverage.withheldFields,
    withheldTitles: snapshot.coverage.withheldTitles,
    validationIssues: issues.length,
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
    itemsPerSec: totalMs > 0 ? Math.round((snapshot.items.length / (totalMs / 1000)) * 10) / 10 : 0,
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
    rows.push(measureSnapshot('live-chain-4000', 'synthetic', buildSyntheticSnapshot(4000, { liveChain: true }), 0));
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
  const snapshot = await buildSnapshot({
    repoPath,
    projectName: label,
    tracker: options?.tracker ?? 'auto',
    maxCommits: options?.maxCommits ?? 10_000,
    withHistory: options?.withHistory ?? false,
    onTimings: (t) => {
      collectMs = t.collectMs;
      areasMs = t.areasMs;
    },
  });
  return measureSnapshot(label, 'real-repo', snapshot, collectMs, areasMs);
}

export function formatBenchmarkMarkdown(rows: BenchmarkRow[], generatedAt: string): string {
  const lines = [
    '# Trajectory Core CLI — Benchmark Report',
    '',
    `[Observed] Generated at \`${generatedAt}\` on Node \`${process.version}\`. Read-only collection (` +
      'metadata mode without per-item `bd history` loops unless requested). `OS MaxRSS` is true process high-water mark (`process.resourceUsage().maxRSS`); `Cycles` counts DFS back-edges; `Stage Total` sums collect + areas + graph + validate + siteExport + render.',
    '',
    '| Subject | Kind | Items | Live | Blocked (unlinked) | Cycles | Commits (matched / items) | Withheld (fields+titles) | Collect ms | Graph ms | Render ms | Stage Total ms | HTML KB | Gzip KB | Cur/Max RSS MB | Issues | Static Assets |',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|',
  ];
  for (const r of rows) {
    lines.push(
      `| ${r.label} | ${r.kind} | ${r.items} | ${r.liveItems} | ${r.blockedItems} (${r.unlinkedBlocked}) | ${r.cycles} | ${r.commitsScanned} (${r.commitsMatched} / ${r.itemsWithCommits}) | ${r.withheldFields + r.withheldTitles} (${r.withheldFields}+${r.withheldTitles}) | ${r.timingsMs.collect} | ${r.timingsMs.graph} | ${r.timingsMs.render} | ${r.timingsMs.total} | ${(r.htmlBytes / 1024).toFixed(1)} | ${(r.gzipBytes / 1024).toFixed(1)} | ${r.currentRssMb}/${r.osMaxRssMb} | ${r.validationIssues} | ${r.offlineAssetClean && r.noScriptBreakout ? 'PASS' : 'FAIL'} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}
