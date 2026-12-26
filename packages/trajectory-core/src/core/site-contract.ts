import { buildDependencyIndex, isClosed, type DependencyIndex } from './graph.js';
import {
  SITE_CONTRACT_VERSION,
  type SiteContractEntity,
  type SiteContractLink,
  type SiteContractRecord,
  type SiteContractSource,
  type TrajectorySnapshot,
  type WorkItem,
} from './types.js';

function encodeSegment(raw: string): string {
  // Keep only letters, digits, and `._~/:-` unencoded per site-contract.md.
  return encodeURIComponent(raw)
    .replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%3A/gi, ':')
    .replace(/%2F/gi, '/')
    .replace(/%2D/gi, '-')
    .replace(/%5F/gi, '_')
    .replace(/%2E/gi, '.')
    .replace(/%7E/gi, '~');
}

function mapState(item: WorkItem, index: DependencyIndex): SiteContractEntity['facts']['state'] {
  if (item.status === 'unknown') return 'unknown';
  if (isClosed(item)) return 'closed';
  if (item.status === 'deferred') return 'deferred';
  if (item.status === 'blocked') return 'blocked';
  if ((index.pendingById.get(item.id)?.length ?? 0) > 0) return 'blocked';
  if (item.status === 'in_progress') return 'active';
  if (item.status === 'review') return 'review';
  if (item.status === 'proposed') return 'proposed';
  if (item.ready === true) return 'ready';
  if (item.status === 'open') return 'planned';
  return 'unknown';
}

function workEntityId(tracker: string, id: string): string {
  if (tracker === 'beads') return `work:bd/${encodeSegment(id)}`;
  if (tracker === 'github' || (tracker === 'fixture' && /^(?:gh|pr)-[1-9][0-9]*$/.test(id))) {
    if (id.startsWith('gh-')) return `work:gh/${encodeSegment(id.slice(3))}`;
    if (id.startsWith('pr-')) return `work:gh-pr/${encodeSegment(id.slice(3))}`;
    return `work:gh/${encodeSegment(id)}`;
  }
  return `work:${encodeSegment(tracker)}/${encodeSegment(id)}`;
}

/**
 * Deterministic mapper from TrajectorySnapshot to `.agents/skills/syzygy/references/site-contract.md`
 * contract 1 (`data/trajectory.json`) and `.agents/skills/syzygy/subskills/trajectory/SKILL.md`.
 *
 * Preserves VIS-2:
 * - Absent, unreadable, or truncated trackers emit `coverage.total: null` and honest source status + reason.
 * - Closed/merged items are never called "done"/"verified"; cost & verified stay "unknown".
 * - Commit subject mentions alone do not prove `inRevision: 'yes'`; `inRevision` remains `'unknown'`
 *   while `commitMentions` reports the observed subject-mention count.
 * - Open work counts exclude `deferred` per site-contract.md.
 */
export function toSiteContract(
  snapshot: TrajectorySnapshot,
  options?: { closedWindowDays?: number },
): SiteContractRecord {
  const closedWindowDays = options?.closedWindowDays ?? 30;
  const captureMs = Date.parse(snapshot.at);
  const cutoffMs = captureMs - closedWindowDays * 86_400_000;
  const index = buildDependencyIndex(snapshot.items);
  const cov = snapshot.coverage;
  const trackerMissing =
    cov.trackerStatus === 'absent' || cov.trackerStatus === 'unreadable' || cov.trackerStatus === 'not-attempted';

  const included: WorkItem[] = [];
  let leftOutEarlierClosed = 0;
  for (const item of snapshot.items) {
    if (!isClosed(item)) {
      included.push(item);
      continue;
    }
    const closedMs = item.closed ? Date.parse(item.closed) : NaN;
    if (Number.isFinite(closedMs) && closedMs >= cutoffMs) {
      included.push(item);
    } else {
      leftOutEarlierClosed++;
    }
  }

  const includedIds = new Set(included.map((i) => i.id));
  const sources: SiteContractSource[] = [];
  const trackerLocator = snapshot.project.tracker === 'beads'
    ? 'Beads (bd --readonly --sandbox)'
    : snapshot.project.tracker === 'github'
      ? 'GitHub Issues & PRs (gh read-only)'
      : snapshot.project.tracker;
  sources.push({
    id: 'tracker',
    locator: trackerLocator,
    status: cov.trackerStatus,
    ...(cov.trackerStatus === 'read' || cov.trackerStatus === 'partial' ? { readAt: snapshot.at } : {}),
    ...(cov.trackerStatus !== 'read'
      ? { reason: cov.trackerReason ?? 'Tracker coverage is incomplete or unavailable.' }
      : {}),
  });
  sources.push({
    id: 'git',
    locator: snapshot.sha ? `Git history at ${snapshot.sha.slice(0, 12)}` : 'Git history',
    status: cov.gitStatus,
    ...(cov.gitStatus === 'read' || cov.gitStatus === 'partial' ? { readAt: snapshot.at } : {}),
    ...(cov.gitStatus !== 'read' ? { reason: cov.gitReason ?? 'Git history could not be read.' } : {}),
  });
  if (cov.withheldFields > 0 || cov.withheldTitles > 0) {
    sources.push({
      id: 'sec5-screening',
      locator: 'SEC-5 screening policy',
      status: 'withheld',
      reason: `${cov.withheldTitles} title(s) and ${cov.withheldFields} text field(s) withheld by secret/active-content screening.`,
    });
  }

  const workId = (id: string) => workEntityId(snapshot.project.tracker, id);

  const entities: SiteContractEntity[] = included.map((item) => {
    const unknownTitle = Boolean(item.titleWithheld || item.titleMissing);
    const titleReason = item.titleWithheld
      ? 'Title withheld by SEC-5 screening.'
      : item.titleMissing
        ? 'Title not supplied by tracker.'
        : undefined;
    const rawTrackerState = typeof item.trackerState === 'string' && item.trackerState
      ? item.trackerState
      : item.status === 'unknown'
        ? 'unknown'
        : item.status;
    return {
      id: workId(item.id),
      title: item.name,
      label: unknownTitle ? 'unknown' : 'observed',
      ...(titleReason ? { reason: titleReason } : {}),
      sources: [`tracker#${item.id}`],
      facts: {
        state: mapState(item, index),
        trackerState: rawTrackerState,
        kind: item.kind,
        priority: item.priority === null ? 'unknown' : item.priority,
        opened: item.created ?? 'unknown',
        closed: item.closed ?? 'unknown',
        // Commit subject mentions do not prove merged-change ancestry (VIS-2).
        inRevision: 'unknown',
        commitMentions: item.refs.length,
        cost: 'unknown',
        verified: 'unknown',
        ...(item.titleWithheld ? { titleWithheld: true } : {}),
      },
    };
  });

  const links: SiteContractLink[] = [];
  const seenEdges = new Set<string>();
  for (const item of included) {
    for (const reqId of item.requires) {
      if (!includedIds.has(reqId)) continue;
      const key = `${item.id}\0${reqId}`;
      if (seenEdges.has(key)) continue;
      seenEdges.add(key);
      links.push({
        from: workId(item.id),
        relation: 'requires',
        to: workId(reqId),
        label: 'observed',
        sources: [`tracker#${item.id}`],
      });
    }
  }

  // Per site-contract.md §Gaps: Open work excludes both closed and deferred items.
  const openItems = index.live.filter((i) => i.status !== 'deferred');
  const openCount = openItems.length;
  const blockedCount = openItems.filter((i) => i.status === 'blocked' || (index.pendingById.get(i.id)?.length ?? 0) > 0).length;
  const top = index.queue[0];

  const headline: SiteContractRecord['headline'] = trackerMissing
    ? {
        text: `Work item count is unknown (${cov.trackerStatus} tracker).`,
        label: 'unknown',
        sources: ['tracker'],
        reason: cov.trackerReason ?? 'No issue tracker was read for this repository.',
      }
    : !cov.populationComplete
      ? {
          text: `${openCount} open item${openCount === 1 ? '' : 's'} shown (${blockedCount} blocked); total population is unknown due to partial collection.`,
          label: 'unknown',
          sources: ['tracker'],
          reason: cov.trackerReason ?? 'Tracker list was truncated or incomplete.',
        }
      : {
          text: openCount === 0
            ? 'No open non-deferred work items recorded in this capture.'
            : top && (index.clearsById.get(top.id) ?? 0) > 0
              ? `${openCount} open item${openCount === 1 ? '' : 's'} (${blockedCount} blocked); ${top.id} clears ${index.clearsById.get(top.id)} directly.`
              : `${openCount} open item${openCount === 1 ? '' : 's'} (${blockedCount} blocked) in ${snapshot.project.name}.`,
          label: 'observed',
          sources: ['tracker'],
        };

  const unknowns: SiteContractRecord['unknowns'] = [
    { question: 'What did this work cost or how much effort did it take?', reason: 'No actual labor or AI usage/cost reports were supplied in this capture.' },
    { question: 'Was closed or merged work independently verified?', reason: 'Independent test/acceptance verification was not collected; closures record tracker state only.' },
    { question: 'Which closed items have merged changes present in the pinned revision?', reason: 'Commit subject ID mentions do not establish merged change ancestry or delivery.' },
  ];
  if (trackerMissing || !cov.populationComplete) {
    unknowns.push({
      question: 'What is the complete work item inventory for this repository?',
      reason: cov.trackerReason ?? 'Tracker inventory was absent, unreadable, or truncated.',
    });
  }
  if (!cov.historyCollected && !trackerMissing) {
    unknowns.push({
      question: 'What is the full event and comment history per work item?',
      reason: cov.historySkippedReason === 'flag'
        ? 'Per-item history was skipped by --no-history.'
        : cov.historySkippedReason === 'item-limit'
          ? 'Per-item history was skipped automatically above the 500-item default cutoff.'
          : cov.historySkippedReason === 'partial-error'
            ? 'One or more per-item history/comment reads failed or timed out.'
            : 'This tracker adapter does not fetch per-item event/comment timelines.',
    });
  }
  if (cov.unresolvedRequiresCount > 0) {
    unknowns.push({
      question: 'What are the targets of unresolved blocking dependencies?',
      reason: `${cov.unresolvedRequiresCount} recorded blocking link(s) referenced IDs outside the loaded population.`,
    });
  }

  const leftOut: Array<{ what: string; why: string }> = [];
  if (leftOutEarlierClosed > 0) {
    leftOut.push({ what: `${leftOutEarlierClosed} items`, why: `Closed more than ${closedWindowDays} days before capture.` });
  }
  if (!cov.populationComplete && !trackerMissing) {
    leftOut.push({ what: 'unknown additional items', why: cov.trackerReason ?? 'Tracker list hit fetch cap or returned partial data.' });
  }

  return {
    contract: SITE_CONTRACT_VERSION,
    surface: 'trajectory',
    revision: snapshot.sha || null,
    headline,
    sources,
    coverage: {
      shown: included.length,
      total: cov.populationComplete ? snapshot.items.length : null,
      rule: `all open items, and items closed in the last ${closedWindowDays} days`,
      leftOut,
    },
    entities,
    links,
    disagreements: [],
    unknowns,
  };
}
