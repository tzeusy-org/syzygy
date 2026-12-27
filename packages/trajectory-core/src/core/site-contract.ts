import {
  buildDependencyIndex,
  hasUnresolvedDependency,
  isBlocked,
  isClosed,
  isReadyToStart,
  type DependencyIndex,
} from './graph.js';
import {
  compareStrictIsoTimestamps,
  compareText,
  dependencyCoverageState,
  isOpenWork,
  isStrictIsoTimestamp,
  isTrackerUnavailable,
  isUnknownStatus,
  normalizeWorkStatus,
  SITE_CONTRACT_VERSION,
  sliceCodeUnitsSafe,
  subtractDaysStrictIso,
  type DependencyCoverageState,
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

function mapState(item: WorkItem, index: DependencyIndex, depCoverage: DependencyCoverageState): SiteContractState {
  const s = normalizeWorkStatus(item.status);
  if (s === 'unknown') return 'unknown';
  if (isClosed(item)) return 'closed';
  if (s === 'deferred') return 'deferred';
  if (isBlocked(item, index)) return 'blocked';
  // Unresolved external links or unknown-status local prerequisites leave readiness/blocking unknown (R2-10 / R3-10).
  if (hasUnresolvedDependency(item, index)) return 'unknown';
  if (s === 'in_progress') return 'active';
  if (s === 'review') return 'review';
  if (s === 'proposed') return 'proposed';
  if (isReadyToStart(item, index, depCoverage)) return 'ready';
  // Neither acceptance into a plan nor complete-coverage readiness was established (VIS-2 / R3-08).
  return 'unknown';
}

function workEntityId(tracker: string, id: string): string {
  if (tracker === 'beads') return `work:bd/${encodeSegment(id)}`;
  if (tracker === 'github' || (tracker === 'fixture' && /^(?:gh|pr)-[1-9][0-9]*$/.test(id))) {
    if (id.startsWith('gh-')) return `work:gh/${encodeSegment(id.slice(3))}`;
    if (id.startsWith('pr-')) return `work:gh-pr/${encodeSegment(id.slice(3))}`;
    // Preserve stable `work:gh/<id>` identity for unambiguous legacy/raw GitHub IDs; genuine collisions with `gh-<id>` fail closed below (Codex R2-09 / Claude F6).
    return `work:gh/${encodeSegment(id)}`;
  }
  return `work:${encodeSegment(tracker)}/${encodeSegment(id)}`;
}

/** Extract the first non-heading prose sentence from a description, or 'unknown' when absent. */
function firstSentence(text: string | null | undefined): string {
  if (!text) return 'unknown';
  const lines = text.split('\n').map((l) => l.trim());
  const proseLine = lines.find(
    (l) => l.length > 0 && !/^#{1,6}\s/.test(l) && !/^[-=*_]{3,}$/.test(l) && !/^```/.test(l),
  );
  if (!proseLine) return 'unknown';
  const cleaned = proseLine.replace(/^(?:[-*+]|\d+[.)])\s+/, '').trim();
  if (!cleaned) return 'unknown';
  const abbrevRe = /\b(?:e\.g|i\.e|vs|etc|dr|mr|mrs|ms|no|fig|vol|approx|est)$/i;
  const endRe = /[.!?](?:\s+|$)/g;
  let sentence = cleaned;
  let m: RegExpExecArray | null;
  while ((m = endRe.exec(cleaned)) !== null) {
    const prefix = cleaned.slice(0, m.index);
    if (cleaned[m.index] === '.' && abbrevRe.test(prefix)) continue;
    sentence = cleaned.slice(0, m.index + 1).trim();
    break;
  }
  return sentence.length > 180 ? `${sliceCodeUnitsSafe(sentence, 179).trimEnd()}…` : sentence;
}

/** Translate legacy internal screening terminology at presentation boundaries without mutating stored snapshot data (Claude R3-5 / Codex R3-07). */
function displayScreeningReason(reason: string | undefined): string | undefined {
  return reason?.replace(/\bSEC-5 screening\b/g, 'content screening');
}

/**
 * Deterministic mapper from TrajectorySnapshot to `.agents/skills/syzygy/references/site-contract.md`
 * contract 1 (`data/trajectory.json`) and `.agents/skills/syzygy/subskills/trajectory/SKILL.md`.
 */
export function toSiteContract(
  snapshot: TrajectorySnapshot,
  options?: { closedWindowDays?: number },
): SiteContractRecord {
  const closedWindowDays = options?.closedWindowDays ?? 30;
  // Always build a fresh index from the current snapshot items so stale/mutated reuse is impossible (Claude R3-3 / Codex R3-02).
  const index = buildDependencyIndex(snapshot.items);
  const cov = snapshot.coverage;
  const depState = dependencyCoverageState(snapshot.project.tracker, cov);
  const trackerMissing = isTrackerUnavailable(cov.trackerStatus);
  const gitReadable = cov.gitStatus === 'read' || cov.gitStatus === 'partial';
  const gitHasWithheldMatches = (cov.withheldCommitSubjects ?? 0) > 0;
  const validCaptureAt = isStrictIsoTimestamp(snapshot.at);
  // Preserve sub-millisecond remainder at the lower 30-day window boundary (R4-10).
  const cutoffIso = validCaptureAt ? subtractDaysStrictIso(snapshot.at, closedWindowDays) : undefined;

  const included: WorkItem[] = [];
  let leftOutEarlierClosed = 0;
  let leftOutFutureClosed = 0;
  let undatedClosed = 0;
  const sortedItems = [...snapshot.items].sort((a, b) => compareText(a.id, b.id));
  for (const item of sortedItems) {
    if (!isClosed(item)) {
      included.push(item);
      continue;
    }
    if (!item.closed) {
      undatedClosed++;
      included.push(item);
      continue;
    }
    if (validCaptureAt && cutoffIso && isStrictIsoTimestamp(item.closed)) {
      if (compareStrictIsoTimestamps(item.closed, snapshot.at) > 0) {
        leftOutFutureClosed++;
      } else if (compareStrictIsoTimestamps(item.closed, cutoffIso) >= 0) {
        included.push(item);
      } else {
        leftOutEarlierClosed++;
      }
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
  const trackerReasonText = displayScreeningReason(cov.trackerReason);
  const gitReasonText = displayScreeningReason(cov.gitReason);
  sources.push({
    id: 'tracker',
    locator: trackerLocator,
    status: cov.trackerStatus,
    ...(cov.trackerStatus === 'read' || cov.trackerStatus === 'partial' ? { readAt: snapshot.at } : {}),
    ...(cov.trackerStatus !== 'read'
      ? { reason: trackerReasonText ?? 'Tracker coverage is incomplete or unavailable.' }
      : {}),
  });
  const effectiveGitStatus = gitReadable && gitHasWithheldMatches ? 'partial' : cov.gitStatus;
  sources.push({
    id: 'git',
    locator: snapshot.sha ? `Git history at ${snapshot.sha.slice(0, 12)}` : 'Git history',
    status: effectiveGitStatus,
    ...(gitReadable ? { readAt: snapshot.at } : {}),
    ...(effectiveGitStatus !== 'read'
      ? {
          reason: [
            gitReasonText,
            gitHasWithheldMatches && !gitReasonText?.toLowerCase().includes('withheld')
              ? `${cov.withheldCommitSubjects} commit subject(s) matching work IDs were withheld by content screening.`
              : undefined,
          ].filter(Boolean).join(' ') || 'Git history could not be read.',
        }
      : {}),
  });
  if (cov.withheldFields > 0 || cov.withheldTitles > 0 || gitHasWithheldMatches) {
    sources.push({
      id: 'sec5-screening',
      locator: 'Content screening policy',
      status: 'withheld',
      reason: `${cov.withheldTitles} title(s), ${cov.withheldFields} text field(s)${gitHasWithheldMatches ? `, and ${cov.withheldCommitSubjects} matching commit subject(s)` : ''} withheld by secret/active-content screening.`,
    });
  }

  const entityIdByItemId = new Map<string, string>();
  const seenEntityIds = new Set<string>();
  for (const item of included) {
    const eid = workEntityId(snapshot.project.tracker, item.id);
    if (seenEntityIds.has(eid)) {
      throw new Error(`Duplicate site-contract entity ID "${eid}" mapped from work item "${item.id}"`);
    }
    seenEntityIds.add(eid);
    entityIdByItemId.set(item.id, eid);
  }
  const workId = (id: string) => entityIdByItemId.get(id) ?? workEntityId(snapshot.project.tracker, id);

  const entities: SiteContractEntity[] = included.map((item) => {
    const unknownTitle = Boolean(item.titleWithheld || item.titleMissing);
    const titleReason = item.titleWithheld
      ? 'Title withheld by content screening.'
      : item.titleMissing
        ? 'Title not supplied by tracker.'
        : undefined;
    const safeTitle = item.titleWithheld ? 'Title withheld' : item.name;
    const rawTrackerState = typeof item.trackerState === 'string' && item.trackerState ? item.trackerState : 'unknown';
    const det = snapshot.details[item.id];
    const mappedState = mapState(item, index, depState);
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

    // When Git coverage is partial (capped/shallow scan or SEC-5 withheld commit subjects), 0 admitted refs cannot prove 0 commits (VIS-2, R1-08).
    const commitMentions: number | 'unknown' = !gitReadable
      ? 'unknown'
      : effectiveGitStatus === 'partial' && item.refs.length === 0
        ? 'unknown'
        : item.refs.length;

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
        // Per trajectory/SKILL.md: waitsOn is a named external person/decision/event; unresolved tracker IDs are disclosed under unknowns.
        waitsOn: 'unknown',
        kind: kindFact,
        priority: priorityFact,
        opened: item.created ?? 'unknown',
        changed: item.updated ?? 'unknown',
        closed: item.closed ?? 'unknown',
        inRevision: 'unknown',
        commitMentions,
        cost: 'unknown',
        verified: 'unknown',
        ...(item.titleWithheld ? { titleWithheld: true } : {}),
      },
    };
  });

  const links: SiteContractLink[] = [];
  const seenEdges = new Set<string>();
  for (const item of included) {
    for (const reqId of [...item.requires].sort(compareText)) {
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

  // Operational confirmed-open items exclude closed, deferred, and unknown/unrecognized-status records;
  // when unknown-status items exist, qualify the site-contract non-closed/non-deferred total explicitly (R5-15 / ASR-05).
  const openItems = index.live.filter(isOpenWork);
  const openCount = openItems.length;
  const unknownStatusCount = index.live.filter(isUnknownStatus).length;
  const contractualNonClosed = openCount + unknownStatusCount;
  const blockedCount = openItems.filter((i) => isBlocked(i, index)).length;
  const unresolvedOnlyCount = openItems.filter((i) => !isBlocked(i, index) && hasUnresolvedDependency(i, index)).length;
  // Provenance covers all live items contributing to inclusion OR exclusion (e.g., label-inferred deferred items; R2-08 / R2-F2).
  const headlineUsesInference = index.live.some((i) => i.statusInferred);
  const hasInferredDeferred = index.live.some((i) => normalizeWorkStatus(i.status) === 'deferred' && i.statusInferred);
  // Foreground only eligible open (non-deferred, non-unknown) enablers in the headline (R1-11).
  const top = index.queue.find(isOpenWork);
  const unresolvedSuffix = unresolvedOnlyCount > 0 ? `; ${unresolvedOnlyCount} with unresolved links` : '';
  const unknownStatusSuffix = unknownStatusCount > 0 ? `; ${unknownStatusCount} with unknown status` : '';
  const partialBlockedClause =
    depState === 'unsupported'
      ? `${blockedCount} marked blocked; blocking dependencies not collected`
      : depState === 'partial'
        ? `${blockedCount} blocked${unresolvedSuffix}; dependency coverage partial`
        : `${blockedCount} blocked${unresolvedSuffix}`;

  const headline: SiteContractRecord['headline'] = trackerMissing
    ? {
        text: `Work item count is unknown (${cov.trackerStatus} tracker).`,
        label: 'unknown',
        sources: ['tracker'],
        reason: trackerReasonText ?? 'No issue tracker was read for this repository.',
      }
    : !cov.populationComplete
      ? {
          text: `${openCount} ${unknownStatusCount > 0 ? 'confirmed ' : ''}open item${openCount === 1 ? '' : 's'} shown (${partialBlockedClause}${unknownStatusSuffix}); total population is unknown due to partial collection.`,
          label: 'unknown',
          sources: ['tracker'],
          reason: trackerReasonText ?? 'Tracker list was truncated or incomplete.',
        }
      : unknownStatusCount > 0
        ? {
            text:
              openCount === 0
                ? `Open work total unknown (0 confirmed open; ${unknownStatusCount} with unknown status) in ${snapshot.project.name}.`
                : `${openCount} confirmed open item${openCount === 1 ? '' : 's'} (${partialBlockedClause}; ${unknownStatusCount} additional with unknown status) in ${snapshot.project.name}.`,
            label: 'unknown',
            sources: ['tracker'],
            reason: `${unknownStatusCount} non-closed, non-deferred item(s) have unknown tracker status (${contractualNonClosed} non-closed/non-deferred total); confirmed open and blocked totals are incomplete.`,
          }
        : {
            text: openCount === 0
              ? hasInferredDeferred
                ? 'No open non-deferred work items recorded in this capture (inferred deferred items excluded).'
                : 'No open non-deferred work items recorded in this capture.'
              : depState === 'complete' && top && (index.clearsById.get(top.id) ?? 0) > 0
                ? `${openCount} open item${openCount === 1 ? '' : 's'} (${blockedCount} blocked${unresolvedSuffix}); ${top.id} clears ${index.clearsById.get(top.id)} directly.`
                : depState === 'complete'
                  ? `${openCount} open item${openCount === 1 ? '' : 's'} (${blockedCount} blocked${unresolvedSuffix}) in ${snapshot.project.name}.`
                  : depState === 'partial'
                    ? `${openCount} open item${openCount === 1 ? '' : 's'} (${blockedCount} blocked${unresolvedSuffix}) in ${snapshot.project.name} (Beads dependency coverage partial).`
                    : blockedCount > 0
                      ? `${openCount} open item${openCount === 1 ? '' : 's'} (${blockedCount} marked blocked; structured blocking dependencies unknown) in ${snapshot.project.name}.`
                      : `${openCount} open item${openCount === 1 ? '' : 's'} in ${snapshot.project.name} (structured blocking dependencies unknown).`,
            label: headlineUsesInference ? 'inferred' : 'observed',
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
      reason: depState === 'partial'
        ? (trackerReasonText
            ? `Beads blocking dependency coverage is partial: ${trackerReasonText}`
            : 'Beads blocking dependency coverage is partial (one or more dependency entries were malformed or unmodeled).')
        : `The ${snapshot.project.tracker} adapter does not collect structured blocking dependency edges.`,
    });
  }
  if (trackerMissing || !cov.populationComplete) {
    unknowns.push({
      question: 'What is the complete work item inventory for this repository?',
      reason: trackerReasonText ?? 'Tracker inventory was absent, unreadable, or truncated.',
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
            ? 'One or more per-item history/comment reads failed or hit the collection budget.'
            : cov.historySkippedReason === 'tracker-unsupported'
              ? 'This tracker adapter does not fetch per-item event/comment timelines.'
              : 'Per-item history was not collected in this capture (reason unspecified).',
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
  if (gitHasWithheldMatches) {
    unknowns.push({
      question: 'Which work items were referenced in withheld commit subjects?',
      reason: `${cov.withheldCommitSubjects} commit subject(s) matched a work item ID but were excluded fail-closed by content screening.`,
    });
  }

  const leftOut: Array<{ what: string; why: string }> = [];
  if (leftOutEarlierClosed > 0) {
    leftOut.push({ what: `${leftOutEarlierClosed} items`, why: `Closed more than ${closedWindowDays} days before capture.` });
  }
  if (leftOutFutureClosed > 0) {
    leftOut.push({ what: `${leftOutFutureClosed} items`, why: 'Closure timestamp is after the capture timestamp.' });
  }
  if (!cov.populationComplete && !trackerMissing) {
    leftOut.push({ what: 'unknown additional items', why: trackerReasonText ?? 'Tracker list hit fetch cap or returned partial data.' });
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
      rule: `all open items, undated closures, and items closed in the last ${closedWindowDays} days through capture`,
      leftOut,
    },
    entities,
    links,
    disagreements: [],
    unknowns,
  };
}
