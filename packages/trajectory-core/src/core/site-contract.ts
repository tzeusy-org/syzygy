import { buildDependencyIndex, isClosed } from './graph.js';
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

function mapState(item: WorkItem): SiteContractEntity['facts']['state'] {
  if (isClosed(item)) return 'closed';
  if (item.status === 'deferred') return 'deferred';
  if (item.status === 'blocked') return 'blocked';
  if (item.status === 'in_progress') return 'active';
  if (item.status === 'review') return 'review';
  if (item.status === 'proposed') return 'proposed';
  if (item.ready) return 'ready';
  return 'planned';
}

/**
 * Deterministic mapper from TrajectorySnapshot to `.agents/skills/syzygy/references/site-contract.md`
 * contract 1 (`data/trajectory.json`).
 *
 * Preserves VIS-2: absent trackers report total=null and headline label='unknown';
 * closed items are never called "done"/"verified"; cost & verified stay "unknown";
 * only recorded unique `requires` edges are emitted (no inferred dependencies).
 */
export function toSiteContract(
  snapshot: TrajectorySnapshot,
  options?: { closedWindowDays?: number },
): SiteContractRecord {
  const closedWindowDays = options?.closedWindowDays ?? 30;
  const captureMs = Date.parse(snapshot.at);
  const cutoffMs = captureMs - closedWindowDays * 86_400_000;
  const index = buildDependencyIndex(snapshot.items);
  const trackerAbsent = snapshot.project.tracker === 'git-only';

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
  const trackerSourceId = trackerAbsent ? 'git-log' : 'tracker';
  sources.push({
    id: trackerSourceId,
    locator: snapshot.project.tracker === 'beads'
      ? 'Beads (bd --readonly --sandbox)'
      : snapshot.project.tracker === 'github'
        ? 'GitHub Issues & PRs (gh read-only)'
        : snapshot.project.tracker,
    status: trackerAbsent ? 'absent' : 'read',
    ...(trackerAbsent
      ? { reason: 'No issue tracker detected in this repository.' }
      : { readAt: snapshot.at }),
  });
  sources.push({
    id: 'git',
    locator: snapshot.sha ? `Git history at ${snapshot.sha.slice(0, 12)}` : 'Git history',
    status: snapshot.sha ? 'read' : 'absent',
    ...(snapshot.sha ? { readAt: snapshot.at } : { reason: 'No Git HEAD revision supplied.' }),
  });
  if (snapshot.coverage.withheldFields > 0 || snapshot.coverage.withheldTitles > 0) {
    sources.push({
      id: 'sec5-screening',
      locator: 'SEC-5 screening policy',
      status: 'withheld',
      reason: `${snapshot.coverage.withheldTitles} title(s) and ${snapshot.coverage.withheldFields} text field(s) withheld by secret/active-content screening.`,
    });
  }

  const trackerPrefix = snapshot.project.tracker === 'beads' ? 'bd' : snapshot.project.tracker === 'github' ? 'gh' : snapshot.project.tracker;
  const workId = (id: string) => `work:${trackerPrefix}/${encodeSegment(id)}`;

  const entities: SiteContractEntity[] = included.map((item) => {
    const inRevision = item.refs.length === 0
      ? 'unknown'
      : item.refs.some((h) => snapshot.gitrefs[h]?.inRevision === true)
        ? true
        : item.refs.every((h) => snapshot.gitrefs[h]?.inRevision === false)
          ? false
          : 'unknown';
    return {
      id: workId(item.id),
      title: item.name,
      label: item.titleWithheld ? 'unknown' : 'observed',
      ...(item.titleWithheld ? { reason: 'Title withheld by SEC-5 screening.' } : {}),
      sources: [trackerSourceId],
      facts: {
        state: mapState(item),
        trackerState: item.status,
        kind: item.kind,
        priority: item.priority,
        createdAt: item.created,
        closedAt: item.closed ?? 'unknown',
        inRevision,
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
        sources: [trackerSourceId],
      });
    }
  }

  const openCount = index.live.length;
  const blockedCount = index.live.filter((i) => i.status === 'blocked').length;
  const top = index.queue[0];

  const headline: SiteContractRecord['headline'] = trackerAbsent
    ? {
        text: 'Work item count is unknown (no issue tracker detected).',
        label: 'unknown',
        sources: [trackerSourceId],
        reason: 'No issue tracker detected in this repository.',
      }
    : {
        text: openCount === 0
          ? 'No open work items recorded in this capture.'
          : top && (index.clearsById.get(top.id) ?? 0) > 0
            ? `${openCount} open item${openCount === 1 ? '' : 's'} (${blockedCount} blocked); ${top.id} clears ${index.clearsById.get(top.id)} directly.`
            : `${openCount} open item${openCount === 1 ? '' : 's'} (${blockedCount} blocked) in ${snapshot.project.name}.`,
        label: 'observed',
        sources: [trackerSourceId],
      };

  const unknowns: SiteContractRecord['unknowns'] = [
    { topic: 'effort-and-cost', reason: 'No actual labor or AI usage/cost reports were supplied in this capture.' },
    { topic: 'verification', reason: 'Independent test/acceptance verification was not collected; closures record tracker state only.' },
  ];
  if (trackerAbsent) {
    unknowns.push({ topic: 'issue-tracker', reason: 'No issue tracker detected in this repository.' });
  }
  if (snapshot.coverage.historyCollected === false && !trackerAbsent) {
    unknowns.push({ topic: 'item-history', reason: 'Per-item tracker events and comments were skipped in this capture.' });
  }

  return {
    contract: SITE_CONTRACT_VERSION,
    surface: 'trajectory',
    revision: snapshot.sha || null,
    headline,
    sources,
    coverage: {
      shown: included.length,
      total: trackerAbsent ? null : snapshot.items.length,
      rule: `all open items, and items closed in the last ${closedWindowDays} days`,
      leftOut: leftOutEarlierClosed > 0
        ? [{ what: `${leftOutEarlierClosed} items`, why: `Closed more than ${closedWindowDays} days before capture.` }]
        : [],
    },
    entities,
    links,
    disagreements: [],
    unknowns,
  };
}
