import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { assignAreas } from '../core/areas.js';
import { isClosed } from '../core/graph.js';
import {
  TRAJECTORY_SCHEMA,
  type EditorialOverlay,
  type SourceStatus,
  type TrajectorySnapshot,
} from '../core/types.js';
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

function emptyTrackerResult(trackerStatus: SourceStatus, trackerReason: string): BeadsCollectionResult {
  return {
    tracker: 'git-only',
    trackerStatus,
    trackerReason,
    populationComplete: false,
    idPrefixes: [],
    items: [],
    details: {},
    unresolvedRequiresCount: 0,
    historyCollected: false,
    historySkippedReason: 'tracker-unsupported',
  };
}

export async function buildSnapshot(options: BuildSnapshotOptions): Promise<TrajectorySnapshot> {
  const repoPath = resolve(options.repoPath);
  const mode: TrackerMode = options.tracker ?? 'auto';
  const screener = createScreener();
  const tCollect0 = performance.now();

  const head = await inspectGitHead(repoPath, screener);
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
    collected = emptyTrackerResult('not-attempted', 'Explicit --tracker git-only selected; issue trackers were not queried.');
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
    // Auto mode: prefer local Beads, then GitHub via gh if available, else disclose honest fallback reason.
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
        collected = gh ?? emptyTrackerResult('unreadable', 'GitHub remote detected, but gh returned no issue data.');
      } catch (err) {
        const detail = err instanceof Error ? err.message.split('\n')[0] : 'unknown error';
        process.stderr.write(`warning: GitHub tracker unreadable (${detail}); falling back to git-only.\n`);
        collected = emptyTrackerResult('unreadable', `GitHub remote detected, but gh failed (${detail}).`);
      }
    } else {
      collected = emptyTrackerResult('absent', 'No Beads database (.beads) or GitHub remote detected in this repository.');
    }
  }

  const itemIds = new Set(collected.items.map((t) => t.id));
  const matchHashNumbers = Boolean(options.githubFixture) || collected.tracker === 'github';
  const trackerUnavailable =
    collected.trackerStatus === 'absent' ||
    collected.trackerStatus === 'unreadable' ||
    collected.trackerStatus === 'not-attempted';

  const git = await collectGit(repoPath, itemIds, screener, {
    maxCommits: options.maxCommits,
    matchHashNumbers,
    captureRecentCount: trackerUnavailable ? 30 : 0,
    head,
  });

  for (const item of collected.items) {
    item.refs = git.refsByItemId.get(item.id) ?? [];
  }
  const collectMs = performance.now() - tCollect0;

  const tAreas0 = performance.now();
  const { areas, areaSource } = assignAreas(collected.items, collected.details, options.overlay?.areas);
  const areasMs = performance.now() - tAreas0;
  options.onTimings?.({ collectMs, areasMs });

  const at = options.asOfIso ?? new Date().toISOString();
  const rawName = options.overlay?.projectName?.trim() || options.projectName?.trim() || basename(repoPath);
  const screenedName = screener.short(rawName);
  const name = typeof screenedName === 'string' && screenedName.length > 0 ? screenedName : 'Project (name withheld)';

  // Compute canonical content digest BEFORE attaching --since comparison fields (VIS-7 determinism).
  const sortedDetails = Object.fromEntries(collected.items.map((item) => [item.id, collected.details[item.id]!]));
  const canonical = JSON.stringify({
    project: { name, repoUrl: git.repoUrl, tracker: collected.tracker },
    sha: git.sha,
    areas,
    items: collected.items,
    details: sortedDetails,
    gitrefs: git.gitrefs,
    ...(git.recentCommits.length > 0 ? { recentCommits: git.recentCommits } : {}),
  });
  const digest = createHash('sha256').update(canonical).digest('hex');

  // Attach comparison delta. If re-running on an unchanged repo (identical digest + prior delta),
  // preserve the prior comparison window rather than collapsing it to an empty diff.
  let previous: string | undefined;
  let priorHead: string | undefined;
  let priorUnfinishedCount: number | undefined;
  if (options.sinceSnapshot) {
    const prior = options.sinceSnapshot;
    const sameContent = prior.digest !== undefined && prior.digest === digest;
    if (sameContent && prior.previous) {
      previous = prior.previous;
      priorHead = prior.priorHead;
      priorUnfinishedCount = prior.priorUnfinishedCount;
      const oldMap = new Map(prior.items.map((t) => [t.id, t.old]));
      for (const item of collected.items) {
        const prevOld = oldMap.get(item.id);
        if (prevOld) item.old = prevOld;
      }
    } else {
      previous = prior.at;
      priorHead = prior.sha || undefined;
      priorUnfinishedCount = prior.items.filter((t) => !isClosed(t)).length;
      const oldStatus = new Map(prior.items.map((t) => [t.id, t.status]));
      for (const item of collected.items) {
        const prevSt = oldStatus.get(item.id);
        if (prevSt) item.old = prevSt;
      }
    }
  }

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
    ...(priorUnfinishedCount !== undefined ? { priorUnfinishedCount } : {}),
    digest,
    areas,
    areaSource,
    items: collected.items,
    details: sortedDetails,
    gitrefs: git.gitrefs,
    ...(git.recentCommits.length > 0 ? { recentCommits: git.recentCommits } : {}),
    coverage: {
      trackerStatus: collected.trackerStatus,
      ...(collected.trackerReason ? { trackerReason: collected.trackerReason } : {}),
      populationComplete: collected.populationComplete,
      gitStatus: git.gitStatus,
      ...(git.gitReason ? { gitReason: git.gitReason } : {}),
      totalCommitsScanned: git.totalCommitsScanned,
      commitsMatchingItems: Object.keys(git.gitrefs).length,
      itemsWithCommits: collected.items.filter((t) => t.refs.length > 0).length,
      totalItems: collected.items.length,
      withheldFields: screener.counts.withheldFields,
      withheldTitles: screener.counts.withheldTitles,
      unresolvedRequiresCount: collected.unresolvedRequiresCount,
      historyCollected: collected.historyCollected,
      ...(collected.historySkippedReason ? { historySkippedReason: collected.historySkippedReason } : {}),
    },
  };
}
