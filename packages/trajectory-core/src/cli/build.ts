import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { assignAreas } from '../core/areas.js';
import { isClosed } from '../core/graph.js';
import {
  compareStrictIsoTimestamps,
  isTrackerUnavailable,
  isUnknownStatus,
  parseStrictIsoTimestamp,
  TRAJECTORY_SCHEMA,
  type EditorialOverlay,
  type SourceStatus,
  type TrajectorySnapshot,
} from '../core/types.js';
import { collectBeads, type BeadsCollectionOptions, type BeadsCollectionResult } from './collect-beads.js';
import { collectGit, inspectGitHead } from './collect-git.js';
import { collectGitHub, parseGitHubSlug, type GitHubCollectionResult, type GitHubFixture } from './collect-github.js';
import { computeCanonicalSnapshotDigest, computeTrackerContentDigest } from './digest.js';
import { computeProjectId, resolvePathFailClosed, sameProjectIdentity } from './paths.js';
import { createScreener, sanitizeDiagnostic, screenOverlay } from './screen.js';

export type TrackerMode = 'auto' | 'beads' | 'github' | 'git-only';

export interface BuildSnapshotOptions {
  repoPath: string;
  projectName?: string;
  /** Raw editorial overlay; screened ONCE inside buildSnapshot so withheld counts are reflected in coverage (R5-09). */
  overlay?: EditorialOverlay;
  /** Optional observer receiving the single SEC-5 screened overlay for downstream HTML rendering (R5-09). */
  onScreenedOverlay?: (overlay: EditorialOverlay) => void;
  /** Optional callback for non-secret warnings (e.g., rejected unsafe overlay patterns). */
  onWarning?: (message: string) => void;
  sinceSnapshot?: TrajectorySnapshot;
  /** True when `sinceSnapshot` was auto-loaded from the output dir rather than supplied explicitly via `--since`. */
  autoSince?: boolean;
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
    dependenciesCollected: false,
    items: [],
    details: {},
    unresolvedRequiresCount: 0,
    historyCollected: false,
    historySkippedReason: 'tracker-unsupported',
  };
}

export async function buildSnapshot(options: BuildSnapshotOptions): Promise<TrajectorySnapshot> {
  const repoPath = resolvePathFailClosed(options.repoPath);
  const mode: TrackerMode = options.tracker ?? 'auto';
  const screener = createScreener();
  const screenedOverlay = options.overlay
    ? screenOverlay(options.overlay, screener, { onWarning: options.onWarning })
    : undefined;
  if (screenedOverlay) {
    options.onScreenedOverlay?.(screenedOverlay);
  }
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
    collected = (await collectGitHub(head.repoUrl, screener, { repoPath, fixture: options.githubFixture }))!;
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
      if (head.remoteStatus === 'unreadable') {
        throw new Error(
          `Unable to inspect Git origin remote (--tracker github): ${head.remoteReason ?? head.headReason ?? 'git command failed'}`,
        );
      }
      throw new Error(`Origin remote is not a GitHub repository (--tracker github): ${head.repoUrl ?? 'none'}`);
    }
    const gh = await collectGitHub(head.repoUrl, screener, { repoPath });
    if (!gh) {
      throw new Error(`Unable to read GitHub issues/PRs for ${slug}`);
    }
    collected = gh;
  } else {
    if (existsSync(join(repoPath, '.beads'))) {
      try {
        collected = await collectBeads(repoPath, screener, {
          withHistory: options.withHistory,
          maxHistoryItems: options.maxHistoryItems,
          asOfIso: options.asOfIso,
          repoUrl: head.repoUrl,
        });
      } catch (err) {
        process.stderr.write(`warning: Beads tracker unreadable (${sanitizeDiagnostic(err, screener)}); falling back to git-only.\n`);
        collected = emptyTrackerResult('unreadable', 'Beads database detected (.beads), but bd could not be read.');
      }
    } else if (parseGitHubSlug(head.repoUrl)) {
      try {
        const gh = await collectGitHub(head.repoUrl, screener, { repoPath });
        collected = gh ?? emptyTrackerResult('unreadable', 'GitHub remote detected, but gh returned no issue data.');
      } catch (err) {
        process.stderr.write(`warning: GitHub tracker unreadable (${sanitizeDiagnostic(err, screener)}); falling back to git-only.\n`);
        collected = emptyTrackerResult('unreadable', 'GitHub remote detected, but gh could not be read.');
      }
    } else if (head.remoteStatus === 'unreadable') {
      // Never claim no GitHub remote exists when Git itself could not be read (VIS-2 / Claude #2).
      collected = emptyTrackerResult(
        'unreadable',
        `No .beads directory found and Git could not be read to inspect origin remote (${head.remoteReason ?? head.headReason ?? 'git unreadable'}).`,
      );
    } else {
      collected = emptyTrackerResult('absent', 'No Beads database (.beads) or GitHub remote detected in this repository.');
    }
  }

  const itemIds = new Set(collected.items.map((t) => t.id));
  if (screenedOverlay?.bets && screenedOverlay.bets.length > 0) {
    if (isTrackerUnavailable(collected.trackerStatus)) {
      options.onWarning?.(
        `${screenedOverlay.bets.length} editorial bet(s) omitted because no issue tracker was read for this capture.`,
      );
    } else {
      const missingBets = screenedOverlay.bets.filter((b) => !itemIds.has(b.focus)).length;
      if (missingBets > 0) {
        options.onWarning?.(
          `${missingBets} editorial bet(s) skipped because their focus item ID was not found in this snapshot.`,
        );
      }
    }
  }
  const matchHashNumbers = Boolean(options.githubFixture) || collected.tracker === 'github';
  const trackerUnavailable = isTrackerUnavailable(collected.trackerStatus);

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
  const { areas, areaSource } = assignAreas(collected.items, collected.details, screenedOverlay?.areas);
  const areasMs = performance.now() - tAreas0;
  options.onTimings?.({ collectMs, areasMs });

  let at: string;
  if (options.asOfIso !== undefined) {
    const parsedAt = parseStrictIsoTimestamp(options.asOfIso);
    if (!parsedAt) throw new Error('Invalid asOfIso timestamp: expected ISO-8601 with timezone');
    at = parsedAt;
  } else {
    at = new Date().toISOString();
  }
  let name: string;
  if (screenedOverlay?.projectName) {
    name = screenedOverlay.projectName;
  } else {
    const rawName = options.projectName?.trim() || basename(repoPath);
    const screenedName = screener.short(rawName);
    name = typeof screenedName === 'string' && screenedName.length > 0 ? screenedName : 'Project (name withheld)';
  }
  const projectId = computeProjectId({
    repoUrl: git.repoUrl,
    repoPath,
    name,
    tracker: collected.tracker,
  });

  // Compute canonical content digest BEFORE attaching --since comparison fields (VIS-7); tracker-content digest is computed lazily only when needed (S-01).
  const sortedDetails = Object.fromEntries(collected.items.map((item) => [item.id, collected.details[item.id]!]));
  const digestInput = {
    project: { id: projectId, name, ...(git.repoUrl ? { repoUrl: git.repoUrl } : {}), tracker: collected.tracker },
    sha: git.sha,
    areas,
    items: collected.items,
    details: sortedDetails,
    gitrefs: git.gitrefs,
    recentCommits: git.recentCommits,
  };
  const digest = computeCanonicalSnapshotDigest(digestInput);

  // Attach comparison delta ONLY across same-project, chronological, complete tracker populations (VIS-2, R3-10, Codex R2-03).
  let previous: string | undefined;
  let priorHead: string | undefined;
  let priorUnfinishedCount: number | undefined;
  let priorUnfinishedBasis: 'confirmed-live-v2' | undefined;
  if (options.sinceSnapshot) {
    const prior = options.sinceSnapshot;
    const sameIdentity = sameProjectIdentity(prior.project, {
      id: projectId,
      repoUrl: git.repoUrl,
      tracker: collected.tracker,
    });
    const chronological = compareStrictIsoTimestamps(prior.at, at) <= 0;
    const comparable =
      sameIdentity &&
      chronological &&
      !isTrackerUnavailable(prior.coverage.trackerStatus) &&
      !trackerUnavailable &&
      prior.coverage.populationComplete &&
      collected.populationComplete;

    if (!comparable) {
      process.stderr.write(
        `warning: skipping --since comparison because populations are not comparable (sameIdentity=${sameIdentity}, chronological=${chronological}, prior=${prior.project.tracker}/${prior.coverage.trackerStatus}/complete=${prior.coverage.populationComplete}, current=${collected.tracker}/${collected.trackerStatus}/complete=${collected.populationComplete}).\n`,
      );
    } else {
      // Preserve an earlier comparison window ONLY during auto-since re-runs when tracker+git content is unchanged
      // AND prior comparison metadata already uses `confirmed-live-v2` semantics (so pre-A-546 counts including unknown-status
      // records cannot fabricate net queue reductions across upgrades; Claude Med #3 / S-01 / Codex R2-03).
      const hasCompatibleBasis = prior.priorUnfinishedBasis === 'confirmed-live-v2';
      const sameContent =
        Boolean(options.autoSince && prior.previous && hasCompatibleBasis) &&
        ((prior.digest !== undefined && prior.digest === digest) ||
          computeTrackerContentDigest(prior) === computeTrackerContentDigest(digestInput));
      if (options.autoSince && sameContent && prior.previous) {
        previous = prior.previous;
        priorHead = prior.priorHead;
        priorUnfinishedCount = prior.priorUnfinishedCount;
        priorUnfinishedBasis = 'confirmed-live-v2';
        const oldMap = new Map(prior.items.map((t) => [t.id, t.old]));
        for (const item of collected.items) {
          const prevOld = oldMap.get(item.id);
          if (prevOld) item.old = prevOld;
        }
      } else {
        previous = prior.at;
        priorHead = prior.sha || undefined;
        // Count only confirmed non-closed, non-unknown items in priorUnfinishedCount so unknown prior states never fabricate net reductions (ASR-03 / Codex R2-03).
        priorUnfinishedCount = prior.items.filter((t) => !isClosed(t) && !isUnknownStatus(t)).length;
        priorUnfinishedBasis = 'confirmed-live-v2';
        const oldStatus = new Map(prior.items.map((t) => [t.id, t.status]));
        for (const item of collected.items) {
          const prevSt = oldStatus.get(item.id);
          if (prevSt) item.old = prevSt;
        }
      }
    }
  }

  return {
    schema: TRAJECTORY_SCHEMA,
    project: {
      id: projectId,
      name,
      ...(git.repoUrl ? { repoUrl: git.repoUrl } : {}),
      tracker: collected.tracker,
    },
    sha: git.sha,
    at,
    ...(previous ? { previous } : {}),
    ...(priorHead ? { priorHead } : {}),
    ...(priorUnfinishedCount !== undefined ? { priorUnfinishedCount } : {}),
    ...(priorUnfinishedBasis ? { priorUnfinishedBasis } : {}),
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
      dependenciesCollected: collected.dependenciesCollected,
      gitStatus: git.gitStatus,
      ...(git.gitReason ? { gitReason: git.gitReason } : {}),
      totalCommitsScanned: git.totalCommitsScanned,
      commitsMatchingItems: Object.keys(git.gitrefs).length,
      itemsWithCommits: collected.items.filter((t) => t.refs.length > 0).length,
      ...(git.withheldCommitSubjects > 0 ? { withheldCommitSubjects: git.withheldCommitSubjects } : {}),
      totalItems: collected.items.length,
      withheldFields: screener.counts.withheldFields,
      withheldTitles: screener.counts.withheldTitles,
      unresolvedRequiresCount: collected.unresolvedRequiresCount,
      historyCollected: collected.historyCollected,
      ...(collected.historySkippedReason ? { historySkippedReason: collected.historySkippedReason } : {}),
    },
  };
}
