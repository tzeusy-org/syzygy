import { buildDependencyIndex, isClosed, type DependencyIndex } from './graph.js';
import {
  isOpenWork,
  isTrackerUnavailable,
  SITE_CONTRACT_VERSION,
  type SiteContractEntity,
  type SiteContractLink,
  type SiteContractRecord,
  type SiteContractSource,
  type SiteContractState,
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

function mapState(item: WorkItem, index: DependencyIndex): SiteContractState {
  if (item.status === 'unknown') return 'unknown';
  if (isClosed(item)) return 'closed';
  if (item.status === 'deferred') return 'deferred';
  if (item.status === 'blocked') return 'blocked';
  if ((index.pendingById.get(item.id)?.length ?? 0) > 0 || (item.unresolvedRequires ?? 0) > 0) return 'blocked';
  if (item.status === 'in_progress') return 'active';
  if (item.status === 'review') return 'review';
  if (item.status === 'proposed') return 'proposed';
  if (item.ready === true) return 'ready';
  // Only map open -> planned when the tracker explicitly reported readiness=false; open with unknown readiness stays unknown (VIS-2).
  if (item.status === 'open' && item.ready === false) return 'planned';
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

function firstSentence(text: string | null | undefined): string {
  if (!text) return 'unknown';
  const line = text.split('\n').map((l) => l.trim()).find(Boolean);
  if (!line) return 'unknown';
  return line.length > 180 ? `${line.slice(0, 179).trimEnd()}…` : line;
}

/**
 * Deterministic mapper from TrajectorySnapshot to `.agents/skills/syzygy/references/site-contract.md`
 * contract 1 (`data/trajectory.json`) and `.agents/skills/syzygy/subskills/trajectory/SKILL.md`.
 */
export function toSiteContract(
  snapshot: TrajectorySnapshot,
  options?: { closedWindowDays?: number; index?: DependencyIndex },
): SiteContractRecord {
  const closedWindowDays = options?.closedWindowDays ?? 30;
  const captureMs = Date.parse(snapshot.at);
  const cutoffMs = captureMs - closedWindowDays * 86_400_000;
  const index = options?.index ?? buildDependencyIndex(snapshot.items);
  const cov = snapshot.coverage;
  const trackerMissing = isTrackerUnavailable(cov.trackerStatus);
  const gitReadable = cov.gitStatus === 'read' || cov.gitStatus === 'partial';

  const included: WorkItem[] = [];
  let leftOutEarlierClosed = 0;
  let undatedClosed = 0;
  for (const item of snapshot.items) {
    if (!isClosed(item)) {
      included.push(item);
      continue;
    }
    if (!item.closed) {
      // Closed item with unknown closure date: keep visible rather than guessing old or recent.
      undatedClosed++;
      included.push(item);
      continue;
    }
    const closedMs = Date.parse(item.closed);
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
    ...(gitReadable ? { readAt: snapshot.at } : {}),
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
    // Never trust a potentially tampered item.name when titleWithheld is set (SEC-5).
    const safeTitle = item.titleWithheld ? 'Title withheld' : item.name;
    // Preserve raw screened tracker state verbatim; never substitute normalized state (VIS-2).
    const rawTrackerState = typeof item.trackerState === 'string' && item.trackerState ? item.trackerState : 'unknown';
    const det = snapshot.details[item.id];
    const mappedState = mapState(item, index);
    const stateFact: SiteContractEntity['facts']['state'] =
      item.statusInferred && mappedState !== 'unknown'
        ? { value: mappedState, label: 'inferred', sources: [`tracker#${item.id}`] }
        : mappedState;
    const kindFact: SiteContractEntity['facts']['kind'] = item.kindInferred
      ? { value: item.kind, label: 'inferred', sources: [`tracker#${item.id}`] }
      : item.kind;
    const priorityFact: SiteContractEntity['facts']['priority'] = item.priority === null
      ? 'unknown'
      : item.priorityInferred
        ? { value: item.priority, label: 'inferred', sources: [`tracker#${item.id}`] }
        : item.priority;

    return {
      id: workId(item.id),
      title: safeTitle,
      label: unknownTitle ? 'unknown' : 'observed',
      ...(titleReason ? { reason: titleReason } : {}),
      sources: gitReadable && item.refs.length > 0 ? [`tracker#${item.id}`, 'git'] : [`tracker#${item.id}`],
      facts: {
        state: stateFact,
        trackerState: rawTrackerState,
        reason: firstSentence(det?.description),
        waitsOn: (item.unresolvedRequires ?? 0) > 0
          ? `${item.unresolvedRequires} unresolved external prerequisite(s)`
          : 'unknown',
        kind: kindFact,
        priority: priorityFact,
        opened: item.created ?? 'unknown',
        changed: item.updated ?? 'unknown',
        closed: item.closed ?? 'unknown',
        inRevision: 'unknown',
        commitMentions: gitReadable ? item.refs.length : 'unknown',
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
      if (reqId === item.id || !includedIds.has(reqId)) continue;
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
  const openItems = index.live.filter(isOpenWork);
  const openCount = openItems.length;
  const blockedCount = openItems.filter(
    (i) => i.status === 'blocked' || (index.pendingById.get(i.id)?.length ?? 0) > 0 || (i.unresolvedRequires ?? 0) > 0,
  ).length;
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
              : cov.dependenciesCollected
                ? `${openCount} open item${openCount === 1 ? '' : 's'} (${blockedCount} blocked) in ${snapshot.project.name}.`
                : `${openCount} open item${openCount === 1 ? '' : 's'} in ${snapshot.project.name} (structured blocking dependencies unknown).`,
          label: 'observed',
          sources: ['tracker'],
        };

  const unknowns: SiteContractRecord['unknowns'] = [
    { question: 'What did this work cost or how much effort did it take?', reason: 'No actual labor or AI usage/cost reports were supplied in this capture.' },
    { question: 'Was closed or merged work independently verified?', reason: 'Independent test/acceptance verification was not collected; closures record tracker state only.' },
    { question: 'Which closed items have merged changes present in the pinned revision?', reason: 'Commit subject ID mentions do not establish merged change ancestry or delivery.' },
  ];
  if (!trackerMissing && !cov.dependenciesCollected) {
    unknowns.push({
      question: 'What blocking dependencies exist between work items?',
      reason: `The ${snapshot.project.tracker} adapter does not collect structured blocking dependency edges.`,
    });
  }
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
            ? 'One or more per-item history/comment reads failed or hit the collection time budget.'
            : 'This tracker adapter does not fetch per-item event/comment timelines.',
    });
  }
  if (cov.unresolvedRequiresCount > 0) {
    unknowns.push({
      question: 'What are the targets of unresolved blocking dependencies?',
      reason: `${cov.unresolvedRequiresCount} recorded blocking link(s) referenced IDs outside the loaded population.`,
    });
  }
  if (undatedClosed > 0) {
    unknowns.push({
      question: 'When were undated closed items closed?',
      reason: `${undatedClosed} closed item(s) had no closure timestamp recorded at the source.`,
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
      rule: `all open items, undated closures, and items closed in the last ${closedWindowDays} days`,
      leftOut,
    },
    entities,
    links,
    disagreements: [],
    unknowns,
  };
}
