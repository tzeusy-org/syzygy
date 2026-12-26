import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { assignAreas } from '../core/areas.js';
import { TRAJECTORY_SCHEMA, type EditorialOverlay, type TrajectorySnapshot } from '../core/types.js';
import { collectBeads, type BeadsCollectionOptions, type BeadsCollectionResult } from './collect-beads.js';
import { collectGit, inspectGitHead } from './collect-git.js';
import { collectGitHub, parseGitHubSlug, type GitHubCollectionResult, type GitHubFixture } from './collect-github.js';
import { createScreener } from './screen.js';

export type TrackerMode = 'auto' | 'beads' | 'github' | 'git-only';

export interface BuildSnapshotOptions {
  repoPath: string;
  projectName?: string;
  overlay?: EditorialOverlay;
  sinceSnapshot?: TrajectorySnapshot;
  tracker?: TrackerMode;
  withHistory?: boolean;
  maxHistoryItems?: number;
  maxCommits?: number;
  asOfIso?: string;
  fixture?: BeadsCollectionOptions['fixture'];
  githubFixture?: GitHubFixture;
  /** Optional stage timing observer used by benchmarkRepo to avoid duplicating collection logic. */
  onTimings?: (timings: { collectMs: number; areasMs: number }) => void;
}

type TrackerResult = BeadsCollectionResult | GitHubCollectionResult;

export async function buildSnapshot(options: BuildSnapshotOptions): Promise<TrajectorySnapshot> {
  const repoPath = resolve(options.repoPath);
  const mode: TrackerMode = options.tracker ?? 'auto';
  const screener = createScreener();
  const tCollect0 = performance.now();

  const head = await inspectGitHead(repoPath);
  let collected: TrackerResult;

  if (options.fixture) {
    collected = await collectBeads(repoPath, screener, {
      withHistory: options.withHistory,
      maxHistoryItems: options.maxHistoryItems,
      asOfIso: options.asOfIso,
      repoUrl: head.repoUrl,
      fixture: options.fixture,
    });
  } else if (options.githubFixture) {
    collected = (await collectGitHub(head.repoUrl, screener, { fixture: options.githubFixture }))!;
  } else if (mode === 'git-only') {
    collected = {
      tracker: 'git-only',
      idPrefixes: [],
      items: [],
      details: {},
      lost: [],
      reconstructedItems: 0,
      historyCollected: false,
    };
  } else if (mode === 'beads') {
    if (!existsSync(join(repoPath, '.beads'))) {
      throw new Error(`No .beads directory found in ${repoPath} (--tracker beads)`);
    }
    collected = await collectBeads(repoPath, screener, {
      withHistory: options.withHistory,
      maxHistoryItems: options.maxHistoryItems,
      asOfIso: options.asOfIso,
      repoUrl: head.repoUrl,
    });
  } else if (mode === 'github') {
    const slug = parseGitHubSlug(head.repoUrl);
    if (!slug) {
      throw new Error(`Origin remote is not a GitHub repository (--tracker github): ${head.repoUrl ?? 'none'}`);
    }
    const gh = await collectGitHub(head.repoUrl, screener);
    if (!gh) {
      throw new Error(`Unable to read GitHub issues/PRs for ${slug}`);
    }
    collected = gh;
  } else {
    // Auto mode: prefer local Beads, then GitHub via gh if available, else honest git-only fallback.
    if (existsSync(join(repoPath, '.beads'))) {
      collected = await collectBeads(repoPath, screener, {
        withHistory: options.withHistory,
        maxHistoryItems: options.maxHistoryItems,
        asOfIso: options.asOfIso,
        repoUrl: head.repoUrl,
      });
    } else if (parseGitHubSlug(head.repoUrl)) {
      try {
        const gh = await collectGitHub(head.repoUrl, screener);
        collected = gh ?? {
          tracker: 'git-only',
          idPrefixes: [],
          items: [],
          details: {},
          lost: [],
          reconstructedItems: 0,
          historyCollected: false,
        };
      } catch {
        // Offline or unauthenticated gh in auto mode degrades honestly to git-only.
        collected = {
          tracker: 'git-only',
          idPrefixes: [],
          items: [],
          details: {},
          lost: [],
          reconstructedItems: 0,
          historyCollected: false,
        };
      }
    } else {
      collected = {
        tracker: 'git-only',
        idPrefixes: [],
        items: [],
        details: {},
        lost: [],
        reconstructedItems: 0,
        historyCollected: false,
      };
    }
  }

  const itemIds = new Set(collected.items.map((t) => t.id));
  const matchHashNumbers = Boolean(options.githubFixture) || collected.tracker === 'github';
  const git = await collectGit(repoPath, itemIds, collected.idPrefixes, screener, {
    maxCommits: options.maxCommits,
    matchHashNumbers,
    captureRecentCount: collected.tracker === 'git-only' ? 30 : 0,
    head,
  });

  if (git.repoUrl && (collected.tracker === 'beads' || options.fixture)) {
    for (const item of collected.items) {
      item.uri = `${git.repoUrl}/beads/${encodeURIComponent(item.id)}`;
    }
  }
  for (const item of collected.items) {
    item.refs = git.refsByItemId.get(item.id) ?? [];
  }

  let previous: string | undefined;
  let priorHead: string | undefined;
  if (options.sinceSnapshot) {
    previous = options.sinceSnapshot.at;
    priorHead = options.sinceSnapshot.sha || undefined;
    const oldStatus = new Map(options.sinceSnapshot.items.map((t) => [t.id, t.status]));
    for (const item of collected.items) {
      const prevSt = oldStatus.get(item.id);
      if (prevSt) item.old = prevSt;
    }
  }
  const collectMs = performance.now() - tCollect0;

  const tAreas0 = performance.now();
  const { areas, areaSource } = assignAreas(collected.items, collected.details, options.overlay?.areas);
  const areasMs = performance.now() - tAreas0;
  options.onTimings?.({ collectMs, areasMs });

  const at = options.asOfIso ?? new Date().toISOString();
  const name = options.overlay?.projectName?.trim() || options.projectName?.trim() || basename(repoPath);

  const sortedDetails = Object.fromEntries(collected.items.map((item) => [item.id, collected.details[item.id]!]));
  const canonical = JSON.stringify({
    sha: git.sha,
    areas,
    items: collected.items,
    details: sortedDetails,
    gitrefs: git.gitrefs,
    ...(git.recentCommits.length > 0 ? { recentCommits: git.recentCommits } : {}),
  });
  const digest = createHash('sha256').update(canonical).digest('hex');

  return {
    schema: TRAJECTORY_SCHEMA,
    project: {
      name,
      repoUrl: git.repoUrl,
      idPrefixes: collected.idPrefixes,
      tracker: collected.tracker,
    },
    sha: git.sha,
    at,
    ...(previous ? { previous } : {}),
    ...(priorHead ? { priorHead } : {}),
    digest,
    areas,
    areaSource,
    items: collected.items,
    details: sortedDetails,
    gitrefs: git.gitrefs,
    ...(git.recentCommits.length > 0 ? { recentCommits: git.recentCommits } : {}),
    lost: collected.lost,
    coverage: {
      totalCommitsScanned: git.totalCommitsScanned,
      commitsMatchingItems: collected.items.filter((t) => t.refs.length > 0).length,
      totalItems: collected.items.length,
      withheldFields: screener.counts.withheldFields,
      withheldTitles: screener.counts.withheldTitles,
      reconstructedItems: collected.reconstructedItems,
      missingHistoryItems: collected.lost.length,
      historyCollected: collected.historyCollected,
      effortReported: false,
      usageReported: false,
    },
  };
}
