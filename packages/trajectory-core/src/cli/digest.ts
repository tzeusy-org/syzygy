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

export type DigestMode = 'snapshot' | 'tracker-content';

function projectItem(item: WorkItem, includeArea: boolean): Record<string, unknown> {
  const sortedRequires = [...item.requires].sort(compareText);
  // Preserve exact WorkItem property order so canonical v1 digests remain compatible with prior v1 captures (R2-01).
  if (includeArea) {
    if (item.old === undefined) return { ...item, requires: sortedRequires };
    const { old: _omitOld, ...rest } = item;
    return { ...rest, requires: sortedRequires };
  }
  const { old: _omitOld, area: _omitArea, ...rest } = item;
  return { ...rest, requires: sortedRequires };
}

function projectDetail(detail: WorkDetail, includeHistory: boolean): WorkDetail {
  if (includeHistory) return detail;
  // Exclude history/comments from tracker-content digest so `--no-history` or history-timeout reruns keep the comparison window (Claude Med #3).
  return { ...detail, comments: [], events: [] };
}

/**
 * Shared canonical SHA-256 projection builder (`S-01` / Claude Simplification #1):
 * - `'snapshot'`: full snapshot content digest (independent of `--since` metadata `item.old`, `previous`, `priorHead`).
 * - `'tracker-content'`: tracker + Git content digest excluding presentation-only overlay overrides (`project.name`, `areas`, `item.area`)
 *   and optional history/comments (`comments`, `events`) so overlay-only or `--no-history` reruns preserve the Change review window.
 */
export function computeDigest(input: CanonicalDigestInput, mode: DigestMode): string {
  const isSnapshot = mode === 'snapshot';
  const sortedItems = [...input.items]
    .sort((a, b) => compareText(a.id, b.id))
    .map((item) => projectItem(item, isSnapshot));
  const sortedDetails = Object.fromEntries(
    sortedItems.map((item) => [item['id'] as string, projectDetail(input.details[item['id'] as string]!, isSnapshot)]),
  );
  const sortedGitrefs = Object.fromEntries(
    Object.keys(input.gitrefs)
      .sort(compareText)
      .map((sha) => [sha, input.gitrefs[sha]!]),
  );
  const canonical = JSON.stringify({
    project: {
      ...(input.project.id !== undefined ? { id: input.project.id } : {}),
      ...(isSnapshot ? { name: input.project.name } : {}),
      ...(input.project.repoUrl !== undefined ? { repoUrl: input.project.repoUrl } : {}),
      tracker: input.project.tracker,
    },
    sha: input.sha,
    ...(isSnapshot ? { areas: input.areas } : {}),
    items: sortedItems,
    details: sortedDetails,
    gitrefs: sortedGitrefs,
    ...(input.recentCommits && input.recentCommits.length > 0 ? { recentCommits: input.recentCommits } : {}),
  });
  return createHash('sha256').update(canonical).digest('hex');
}

export function computeCanonicalSnapshotDigest(input: CanonicalDigestInput): string {
  return computeDigest(input, 'snapshot');
}

export function computeTrackerContentDigest(input: CanonicalDigestInput): string {
  return computeDigest(input, 'tracker-content');
}

/**
 * Legacy v1 digest compatibility check for snapshots emitted by commit `543f1177c`
 * (which placed `area` at the end of each serialized item object, R2-01).
 */
function computeLegacyAreaTailDigest(input: CanonicalDigestInput): string {
  const sortedItems = [...input.items]
    .sort((a, b) => compareText(a.id, b.id))
    .map((item) => {
      const sortedRequires = [...item.requires].sort(compareText);
      const { old: _omitOld, area, ...rest } = item;
      return { ...rest, requires: sortedRequires, area };
    });
  const sortedDetails = Object.fromEntries(sortedItems.map((item) => [item.id, input.details[item.id]!]));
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

/** Verify a snapshot's declared digest against both canonical v1 and legacy v1 representations (R2-01). */
export function matchesSnapshotDigest(input: CanonicalDigestInput, expectedDigest: string): boolean {
  return (
    computeCanonicalSnapshotDigest(input) === expectedDigest ||
    computeLegacyAreaTailDigest(input) === expectedDigest
  );
}
