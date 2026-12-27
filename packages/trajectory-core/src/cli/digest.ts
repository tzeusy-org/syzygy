import { createHash } from 'node:crypto';
import {
  compareText,
  sortCommitRefsCanonical,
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

interface InternalDigestOptions {
  mode: DigestMode;
  /** Compatibility projection for snapshots emitted by commit `543f1177c` (`area` at object tail, R2-01). */
  legacyAreaTail?: boolean;
  /** Compatibility projection for historical v1 snapshots whose `item.refs` kept raw Git-log order (R3-01). */
  preserveRawRefs?: boolean;
}

function projectItem(
  item: WorkItem,
  gitrefs: Record<string, GitRef>,
  opts: InternalDigestOptions,
): Record<string, unknown> {
  const sortedRequires = [...item.requires].sort(compareText);
  const refs = opts.preserveRawRefs ? item.refs : sortCommitRefsCanonical(item.refs, gitrefs);
  if (opts.mode === 'tracker-content') {
    const { old: _omitOld, area: _omitArea, ...rest } = item;
    return { ...rest, requires: sortedRequires, refs };
  }
  if (opts.legacyAreaTail) {
    const { old: _omitOld, area, ...rest } = item;
    return { ...rest, requires: sortedRequires, refs, area };
  }
  // Preserve exact WorkItem property order so canonical v1 digests remain compatible with prior v1 captures (R2-01).
  if (item.old === undefined) return { ...item, requires: sortedRequires, refs };
  const { old: _omitOld, ...rest } = item;
  return { ...rest, requires: sortedRequires, refs };
}

function projectDetail(detail: WorkDetail, includeHistory: boolean): WorkDetail {
  if (includeHistory) return detail;
  // Exclude history/comments from tracker-content digest so `--no-history` or history-timeout reruns keep the comparison window (Claude Med #3).
  return { ...detail, comments: [], events: [] };
}

function computeDigestInternal(input: CanonicalDigestInput, opts: InternalDigestOptions): string {
  const isSnapshot = opts.mode === 'snapshot';
  const sortedItems = [...input.items]
    .sort((a, b) => compareText(a.id, b.id))
    .map((item) => projectItem(item, input.gitrefs, opts));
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

/**
 * Shared canonical SHA-256 projection builder (`S-01` / Claude Simplification #1 & #2):
 * - `'snapshot'`: full snapshot content digest (independent of `--since` metadata `item.old`, `previous`, `priorHead`).
 * - `'tracker-content'`: tracker + Git content digest excluding presentation-only overlay overrides (`project.name`, `areas`, `item.area`)
 *   and optional history/comments (`comments`, `events`) so overlay-only or `--no-history` reruns preserve the Change review window.
 */
export function computeDigest(input: CanonicalDigestInput, mode: DigestMode): string {
  return computeDigestInternal(input, { mode });
}

export function computeCanonicalSnapshotDigest(input: CanonicalDigestInput): string {
  return computeDigest(input, 'snapshot');
}

export function computeTrackerContentDigest(input: CanonicalDigestInput): string {
  return computeDigest(input, 'tracker-content');
}

/** Verify a snapshot's declared digest against canonical v1 and compatible legacy v1 formats (R2-01 / R3-01 / S-01). */
export function matchesSnapshotDigest(input: CanonicalDigestInput, expectedDigest: string): boolean {
  return (
    computeDigestInternal(input, { mode: 'snapshot' }) === expectedDigest ||
    computeDigestInternal(input, { mode: 'snapshot', preserveRawRefs: true }) === expectedDigest ||
    computeDigestInternal(input, { mode: 'snapshot', legacyAreaTail: true, preserveRawRefs: true }) === expectedDigest
  );
}
