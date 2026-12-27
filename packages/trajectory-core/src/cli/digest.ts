import { createHash } from 'node:crypto';
import {
  compareText,
  sortCommitRefsCanonical,
  sortObjectKeysDeep,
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
  /** Compatibility mode for historical v1 snapshots that serialized JS property insertion order (R4-13). */
  legacyInsertionOrder?: boolean;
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
  let projected: Record<string, unknown>;
  if (opts.mode === 'tracker-content') {
    const { old: _omitOld, area: _omitArea, ...rest } = item;
    projected = { ...rest, requires: sortedRequires, refs };
  } else if (opts.legacyAreaTail) {
    const { old: _omitOld, area, ...rest } = item;
    projected = { ...rest, requires: sortedRequires, refs, area };
  } else if (item.old === undefined) {
    projected = { ...item, requires: sortedRequires, refs };
  } else {
    const { old: _omitOld, ...rest } = item;
    projected = { ...rest, requires: sortedRequires, refs };
  }
  return opts.legacyInsertionOrder ? projected : sortObjectKeysDeep(projected);
}

function projectDetail(detail: WorkDetail, includeHistory: boolean, sortKeys: boolean): WorkDetail {
  const projected = includeHistory ? detail : { ...detail, comments: [], events: [] };
  return sortKeys ? sortObjectKeysDeep(projected) : projected;
}

function computeDigestInternal(input: CanonicalDigestInput, opts: InternalDigestOptions): string {
  const isSnapshot = opts.mode === 'snapshot';
  const sortKeys = !opts.legacyInsertionOrder;
  const sortedItems = [...input.items]
    .sort((a, b) => compareText(a.id, b.id))
    .map((item) => projectItem(item, input.gitrefs, opts));
  const sortedDetails = Object.fromEntries(
    sortedItems.map((item) => [item['id'] as string, projectDetail(input.details[item['id'] as string]!, isSnapshot, sortKeys)]),
  );
  const sortedGitrefs = Object.fromEntries(
    Object.keys(input.gitrefs)
      .sort(compareText)
      .map((sha) => [sha, sortKeys ? sortObjectKeysDeep(input.gitrefs[sha]!) : input.gitrefs[sha]!]),
  );
  const recentCommits =
    input.recentCommits && input.recentCommits.length > 0
      ? sortKeys
        ? input.recentCommits.map((rc) => sortObjectKeysDeep(rc))
        : input.recentCommits
      : undefined;
  const payload = {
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
    ...(recentCommits ? { recentCommits } : {}),
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

/**
 * Shared canonical SHA-256 projection builder (`S-01` / R4-13):
 * - `'snapshot'`: key-order-independent full snapshot content digest (independent of `--since` metadata `item.old`, `previous`, `priorHead`).
 * - `'tracker-content'`: key-order-independent tracker + Git content digest excluding presentation-only overlay overrides
 *   (`project.name`, `areas`, `item.area`) and optional history/comments (`comments`, `events`) so overlay-only or `--no-history` reruns preserve Change review windows.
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

/**
 * Verify a snapshot's declared digest against current key-sorted canonical v1 AND historical v1 serialization formats
 * (`1f955e285`, `543f1177c`, `63934c2b3`, `53bf513ff`) using one shared projection body (R2-01 / R3-01 / R4-13).
 */
export function matchesSnapshotDigest(input: CanonicalDigestInput, expectedDigest: string): boolean {
  return (
    computeDigestInternal(input, { mode: 'snapshot' }) === expectedDigest ||
    computeDigestInternal(input, { mode: 'snapshot', legacyInsertionOrder: true }) === expectedDigest ||
    computeDigestInternal(input, { mode: 'snapshot', legacyInsertionOrder: true, preserveRawRefs: true }) === expectedDigest ||
    computeDigestInternal(input, { mode: 'snapshot', legacyInsertionOrder: true, legacyAreaTail: true, preserveRawRefs: true }) === expectedDigest
  );
}
