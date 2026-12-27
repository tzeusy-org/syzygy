import { createHash } from 'node:crypto';
import {
  compareText,
  type GitRef,
  type RecentCommit,
  type TrajectoryProject,
  type WorkDetail,
  type WorkItem,
} from '../core/types.js';

export interface CanonicalDigestInput {
  project: TrajectoryProject;
  sha: string;
  areas: string[];
  items: WorkItem[];
  details: Record<string, WorkDetail>;
  gitrefs: Record<string, GitRef>;
  recentCommits?: RecentCommit[];
}

function canonicalizeItemForDigest(item: WorkItem, includeArea: boolean): Omit<WorkItem, 'old' | 'area'> & { area?: number } {
  const sortedRequires = [...item.requires].sort(compareText);
  const { old: _omitOld, area, ...rest } = item;
  return includeArea
    ? { ...rest, requires: sortedRequires, area }
    : { ...rest, requires: sortedRequires };
}

/**
 * Shared canonical content SHA-256 digest used across fresh collection (`build.ts`),
 * imported snapshot re-admission (`screen.ts`), and tamper verification (`main.ts`).
 * Independent of comparison-only `--since` metadata (`item.old`, `previous`, `priorHead`).
 */
export function computeCanonicalSnapshotDigest(input: CanonicalDigestInput): string {
  const sortedItems = [...input.items]
    .sort((a, b) => compareText(a.id, b.id))
    .map((item) => canonicalizeItemForDigest(item, true));
  const sortedDetails = Object.fromEntries(
    sortedItems.map((item) => [item.id, input.details[item.id]!]),
  );
  const sortedGitrefs = Object.fromEntries(
    Object.keys(input.gitrefs)
      .sort(compareText)
      .map((sha) => [sha, input.gitrefs[sha]!]),
  );
  const canonical = JSON.stringify({
    project: {
      ...(input.project.id !== undefined ? { id: input.project.id } : {}),
      name: input.project.name,
      ...(input.project.repoUrl !== undefined ? { repoUrl: input.project.repoUrl } : {}),
      tracker: input.project.tracker,
    },
    sha: input.sha,
    areas: input.areas,
    items: sortedItems,
    details: sortedDetails,
    gitrefs: sortedGitrefs,
    ...(input.recentCommits && input.recentCommits.length > 0 ? { recentCommits: input.recentCommits } : {}),
  });
  return createHash('sha256').update(canonical).digest('hex');
}

/**
 * Tracker + Git content digest excluding presentation-only overlay overrides (`project.name`, `areas`, `item.area`)
 * so rerunning with an updated `--overlay` preserves the prior auto-`--since` Change review window (Claude Med #3).
 */
export function computeTrackerContentDigest(input: CanonicalDigestInput): string {
  const sortedItems = [...input.items]
    .sort((a, b) => compareText(a.id, b.id))
    .map((item) => canonicalizeItemForDigest(item, false));
  const sortedDetails = Object.fromEntries(
    sortedItems.map((item) => [item.id, input.details[item.id]!]),
  );
  const sortedGitrefs = Object.fromEntries(
    Object.keys(input.gitrefs)
      .sort(compareText)
      .map((sha) => [sha, input.gitrefs[sha]!]),
  );
  const canonical = JSON.stringify({
    project: {
      ...(input.project.id !== undefined ? { id: input.project.id } : {}),
      ...(input.project.repoUrl !== undefined ? { repoUrl: input.project.repoUrl } : {}),
      tracker: input.project.tracker,
    },
    sha: input.sha,
    items: sortedItems,
    details: sortedDetails,
    gitrefs: sortedGitrefs,
    ...(input.recentCommits && input.recentCommits.length > 0 ? { recentCommits: input.recentCommits } : {}),
  });
  return createHash('sha256').update(canonical).digest('hex');
}
