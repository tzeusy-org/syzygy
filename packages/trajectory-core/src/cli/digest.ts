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

/**
 * Shared canonical content SHA-256 digest used across both fresh collection (`build.ts`)
 * and imported snapshot re-admission (`screen.ts`) so content identity stays consistent
 * and independent of comparison-only `--since` metadata (`item.old`, `previous`, `priorHead`).
 */
export function computeCanonicalSnapshotDigest(input: CanonicalDigestInput): string {
  const sortedItems = [...input.items]
    .sort((a, b) => compareText(a.id, b.id))
    .map((item) => {
      if (item.old === undefined) return item;
      const { old: _omit, ...rest } = item;
      return rest;
    });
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
