import { performance } from 'node:perf_hooks';
import { gzipSync } from 'node:zlib';
import { assignAreas } from '../core/areas.js';
import { buildDependencyIndex } from '../core/graph.js';
import { renderTrajectoryHtml } from '../core/render.js';
import { toSiteContract } from '../core/site-contract.js';
import { TRAJECTORY_SCHEMA, type TrajectorySnapshot, type WorkDetail, type WorkItem } from '../core/types.js';
import { validateSnapshot } from '../core/validate.js';
import { collectBeads } from './collect-beads.js';
import { collectGit } from './collect-git.js';
import { createScreener } from './screen.js';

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
  peakRssMb: number;
  itemsPerSec: number;
  offlineClean: boolean;
  noScriptBreakout: boolean;
}

/**
 * Generate a deterministic synthetic snapshot of `count` items with realistic epics,
 * labels, blocking DAG edges (plus 1 intentional cycle at count >= 10), and 1 withheld field.
 */
export function buildSyntheticSnapshot(count: number): TrajectorySnapshot {
  const baseMs = Date.parse('2026-12-01T00:00:00.000Z');
  const items: WorkItem[] = [];
  const details: Record<string, WorkDetail> = {};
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
      status: 'open',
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
      status,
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
    items: items.sort((a, b) => a.id.localeCompare(b.id)),
    details,
    gitrefs: {},
    lost: [],
    coverage: {
      totalCommitsScanned: 0,
      commitsMatchingItems: 0,
      totalItems: items.length,
      withheldFields: count > epicCount ? 1 : 0,
      withheldTitles: 0,
      reconstructedItems: 0,
      missingHistoryItems: 0,
      effortReported: false,
      usageReported: false,
    },
  };
}

function measureSnapshot(label: string, kind: 'synthetic' | 'real-repo', snapshot: TrajectorySnapshot, collectMs: number): BenchmarkRow {
  const tAreas0 = performance.now();
  const { areas, areaSource } = assignAreas(snapshot.items, snapshot.details);
  snapshot.areas = areas;
  snapshot.areaSource = areaSource;
  const areasMs = performance.now() - tAreas0;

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
  const rssMb = Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10;

  const scriptCount = (html.match(/<\/script>/gi) ?? []).length;
  const stripped = html
    .replace(/<script id="trajectory-data"[\s\S]*?<\/script>/i, '')
    .replace(/<script>[\s\S]*?<\/script>/i, '');
  const hasExternalUrl = /(?:src|href)=["'](?:https?:)?\/\/|url\(["']?(?:https?:)?\/\//i.test(stripped);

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
    peakRssMb: rssMb,
    itemsPerSec: totalMs > 0 ? Math.round((snapshot.items.length / (totalMs / 1000)) * 10) / 10 : 0,
    offlineClean: !hasExternalUrl,
    noScriptBreakout: scriptCount === 2,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function benchmarkSynthetic(sizes: number[] = [100, 1000, 5000]): Promise<BenchmarkRow[]> {
  return sizes.map((size) => measureSnapshot(`synthetic-${size}`, 'synthetic', buildSyntheticSnapshot(size), 0));
}

export async function benchmarkRepo(repoPath: string, label: string, options?: { maxCommits?: number; withHistory?: boolean }): Promise<BenchmarkRow> {
  const t0 = performance.now();
  const screener = createScreener();
  const beads = await collectBeads(repoPath, screener, { withHistory: options?.withHistory ?? false });
  const itemIds = new Set(beads.items.map((t) => t.id));
  const git = await collectGit(repoPath, itemIds, beads.idPrefixes, screener, { maxCommits: options?.maxCommits ?? 10_000 });
  for (const item of beads.items) {
    item.refs = git.refsByItemId.get(item.id) ?? [];
    if (git.repoUrl) {
      item.uri = `${git.repoUrl}/beads/${encodeURIComponent(item.id)}`;
    }
  }
  const collectMs = performance.now() - t0;
  const snapshot: TrajectorySnapshot = {
    schema: TRAJECTORY_SCHEMA,
    project: {
      name: label,
      repoUrl: git.repoUrl,
      idPrefixes: beads.idPrefixes,
      tracker: beads.tracker,
    },
    sha: git.sha,
    at: new Date().toISOString(),
    areas: [],
    areaSource: 'auto-derived',
    items: beads.items,
    details: beads.details,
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
      effortReported: false,
      usageReported: false,
    },
  };
  return measureSnapshot(label, 'real-repo', snapshot, collectMs);
}

export function formatBenchmarkMarkdown(rows: BenchmarkRow[], generatedAt: string): string {
  const lines = [
    '# Trajectory Core CLI — Benchmark Report',
    '',
    `[Observed] Generated at \`${generatedAt}\` on Node \`${process.version}\`. Read-only collection (` +
      'metadata mode without per-item `bd history` loops unless requested). RSS is process-cumulative high-water mark; Cycles counts DFS back-edges.',
    '',
    '| Subject | Kind | Items | Live | Blocked (unlinked) | Cycles | Commits (matched) | Withheld | Collect ms | Graph ms | Render ms | Total ms | HTML KB | Gzip KB | RSS MB | Issues | Offline |',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|',
  ];
  for (const r of rows) {
    lines.push(
      `| ${r.label} | ${r.kind} | ${r.items} | ${r.liveItems} | ${r.blockedItems} (${r.unlinkedBlocked}) | ${r.cycles} | ${r.commitsScanned} (${r.commitsMatched}) | ${r.withheldFields + r.withheldTitles} | ${r.timingsMs.collect} | ${r.timingsMs.graph} | ${r.timingsMs.render} | ${r.timingsMs.total} | ${(r.htmlBytes / 1024).toFixed(1)} | ${(r.gzipBytes / 1024).toFixed(1)} | ${r.peakRssMb} | ${r.validationIssues} | ${r.offlineClean && r.noScriptBreakout ? 'PASS' : 'FAIL'} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}
