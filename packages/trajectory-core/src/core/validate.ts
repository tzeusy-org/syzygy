import { TRAJECTORY_SCHEMA, type SourceStatus, type TrajectorySnapshot } from './types.js';

export interface ValidationIssue {
  code: string;
  message: string;
  itemId?: string;
}

const SOURCE_STATUSES = new Set<SourceStatus>(['read', 'partial', 'absent', 'unreadable', 'withheld', 'not-attempted']);
const GIT_STATUSES = new Set(['read', 'partial', 'absent', 'unreadable']);

export function validateSnapshot(snapshot: TrajectorySnapshot): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    return [{ code: 'SHAPE', message: 'Snapshot must be a JSON object' }];
  }
  if (snapshot.schema !== TRAJECTORY_SCHEMA) {
    issues.push({ code: 'SCHEMA', message: `Expected schema ${TRAJECTORY_SCHEMA}, got ${String(snapshot.schema)}` });
  }
  if (!snapshot.project || typeof snapshot.project !== 'object' || Array.isArray(snapshot.project)) {
    issues.push({ code: 'PROJECT', message: 'Missing project object' });
  } else {
    if (typeof snapshot.project.name !== 'string' || !snapshot.project.name.trim()) {
      issues.push({ code: 'PROJECT_NAME', message: 'Missing project.name' });
    }
    if (typeof snapshot.project.tracker !== 'string' || !snapshot.project.tracker.trim()) {
      issues.push({ code: 'PROJECT_TRACKER', message: 'Missing project.tracker' });
    }
    if (!Array.isArray(snapshot.project.idPrefixes)) {
      issues.push({ code: 'PROJECT_PREFIXES', message: 'project.idPrefixes must be an array' });
    }
  }
  if (typeof snapshot.sha !== 'string') {
    issues.push({ code: 'SHA', message: 'snapshot.sha must be a string' });
  }
  if (typeof snapshot.at !== 'string' || !Number.isFinite(Date.parse(snapshot.at))) {
    issues.push({ code: 'CAPTURE_TIME', message: `Invalid snapshot.at timestamp: ${String(snapshot.at)}` });
  }
  if (snapshot.previous !== undefined && (typeof snapshot.previous !== 'string' || !Number.isFinite(Date.parse(snapshot.previous)))) {
    issues.push({ code: 'PREVIOUS_TIME', message: `Invalid snapshot.previous timestamp: ${String(snapshot.previous)}` });
  }
  if (
    snapshot.priorUnfinishedCount !== undefined &&
    (!Number.isInteger(snapshot.priorUnfinishedCount) || snapshot.priorUnfinishedCount < 0)
  ) {
    issues.push({ code: 'PRIOR_UNFINISHED', message: 'snapshot.priorUnfinishedCount must be a non-negative integer' });
  }
  if (!Array.isArray(snapshot.areas) || snapshot.areas.length === 0 || !snapshot.areas.every((a) => typeof a === 'string')) {
    issues.push({ code: 'AREAS', message: 'snapshot.areas must be a non-empty array of strings' });
  }
  if (!snapshot.gitrefs || typeof snapshot.gitrefs !== 'object' || Array.isArray(snapshot.gitrefs)) {
    issues.push({ code: 'GITREFS', message: 'snapshot.gitrefs must be an object' });
  }
  if (snapshot.recentCommits !== undefined && !Array.isArray(snapshot.recentCommits)) {
    issues.push({ code: 'RECENT_COMMITS', message: 'snapshot.recentCommits must be an array when present' });
  }
  if (!snapshot.coverage || typeof snapshot.coverage !== 'object' || Array.isArray(snapshot.coverage)) {
    issues.push({ code: 'COVERAGE', message: 'snapshot.coverage must be an object' });
  } else {
    const c = snapshot.coverage;
    if (!SOURCE_STATUSES.has(c.trackerStatus)) {
      issues.push({ code: 'COVERAGE_TRACKER_STATUS', message: `Invalid coverage.trackerStatus: ${String(c.trackerStatus)}` });
    }
    if (!GIT_STATUSES.has(c.gitStatus)) {
      issues.push({ code: 'COVERAGE_GIT_STATUS', message: `Invalid coverage.gitStatus: ${String(c.gitStatus)}` });
    }
    if (typeof c.populationComplete !== 'boolean') {
      issues.push({ code: 'COVERAGE_POPULATION', message: 'coverage.populationComplete must be a boolean' });
    }
    for (const key of ['totalCommitsScanned', 'commitsMatchingItems', 'itemsWithCommits', 'totalItems', 'withheldFields', 'withheldTitles', 'unresolvedRequiresCount'] as const) {
      const val = c[key];
      if (!Number.isInteger(val) || val < 0) {
        issues.push({ code: 'COVERAGE_COUNT', message: `coverage.${key} must be a non-negative integer` });
      }
    }
  }
  if (!Array.isArray(snapshot.items)) {
    issues.push({ code: 'ITEMS', message: 'snapshot.items must be an array' });
    return issues;
  }
  if (!snapshot.details || typeof snapshot.details !== 'object' || Array.isArray(snapshot.details)) {
    issues.push({ code: 'DETAILS', message: 'snapshot.details must be an object' });
    return issues;
  }

  const areaCount = Array.isArray(snapshot.areas) ? snapshot.areas.length : 0;
  const ids = new Set<string>();
  const uris = new Set<string>();
  for (const item of snapshot.items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      issues.push({ code: 'ITEM_SHAPE', message: 'Work item must be an object' });
      continue;
    }
    if (!item.id || typeof item.id !== 'string') {
      issues.push({ code: 'MISSING_ID', message: 'Work item missing id' });
      continue;
    }
    if (ids.has(item.id)) {
      issues.push({ code: 'DUP_ID', message: `Duplicate work item id: ${item.id}`, itemId: item.id });
    }
    ids.add(item.id);
    if (!item.uri || typeof item.uri !== 'string') {
      issues.push({ code: 'MISSING_URI', message: `Work item ${item.id} missing uri`, itemId: item.id });
    } else if (uris.has(item.uri)) {
      issues.push({ code: 'DUP_URI', message: `Duplicate work item uri: ${item.uri}`, itemId: item.id });
    }
    uris.add(item.uri);
    if (typeof item.name !== 'string' || !item.name) {
      issues.push({ code: 'ITEM_NAME', message: `Item ${item.id} missing name`, itemId: item.id });
    }
    if (typeof item.kind !== 'string' || !item.kind) {
      issues.push({ code: 'ITEM_KIND', message: `Item ${item.id} missing kind`, itemId: item.id });
    }
    if (typeof item.status !== 'string' || !item.status) {
      issues.push({ code: 'ITEM_STATUS', message: `Item ${item.id} missing status`, itemId: item.id });
    }
    if (item.priority !== null && (typeof item.priority !== 'number' || !Number.isInteger(item.priority) || item.priority < 0)) {
      issues.push({ code: 'ITEM_PRIORITY', message: `Item ${item.id} has invalid priority ${String(item.priority)}`, itemId: item.id });
    }
    if (item.ready !== null && typeof item.ready !== 'boolean') {
      issues.push({ code: 'ITEM_READY', message: `Item ${item.id} ready must be boolean or null`, itemId: item.id });
    }
    if (Boolean(item.closed) !== (item.status === 'closed')) {
      issues.push({
        code: 'CLOSED_STATUS_MISMATCH',
        message: `Item ${item.id} has status=${item.status} but closed=${String(item.closed)}`,
        itemId: item.id,
      });
    }
    if (!Number.isInteger(item.area) || item.area < 0 || item.area >= areaCount) {
      issues.push({
        code: 'AREA_RANGE',
        message: `Item ${item.id} has out-of-range area index ${String(item.area)}`,
        itemId: item.id,
      });
    }
    if (item.created !== null && (typeof item.created !== 'string' || !Number.isFinite(Date.parse(item.created)))) {
      issues.push({ code: 'ITEM_CREATED', message: `Item ${item.id} has invalid created date`, itemId: item.id });
    }
    if (item.closed !== undefined && (typeof item.closed !== 'string' || !Number.isFinite(Date.parse(item.closed)))) {
      issues.push({ code: 'ITEM_CLOSED', message: `Item ${item.id} has invalid closed date`, itemId: item.id });
    }
    if (!Array.isArray(item.requires) || !item.requires.every((r) => typeof r === 'string')) {
      issues.push({ code: 'REQUIRES_SHAPE', message: `Item ${item.id} requires must be an array of strings`, itemId: item.id });
    }
    if (!Array.isArray(item.refs) || !item.refs.every((r) => typeof r === 'string')) {
      issues.push({ code: 'REFS_SHAPE', message: `Item ${item.id} refs must be an array of strings`, itemId: item.id });
    }
  }

  for (const item of snapshot.items) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string') continue;
    if (Array.isArray(item.requires)) {
      for (const reqId of item.requires) {
        if (!ids.has(reqId)) {
          issues.push({
            code: 'DANGLING_REQUIRES',
            message: `Item ${item.id} requires unknown item ${reqId}`,
            itemId: item.id,
          });
        }
      }
    }
    if (item.parent !== undefined) {
      if (item.parent === item.id) {
        issues.push({ code: 'SELF_PARENT', message: `Item ${item.id} cannot be its own parent`, itemId: item.id });
      } else if (!ids.has(item.parent)) {
        issues.push({
          code: 'DANGLING_PARENT',
          message: `Item ${item.id} has unknown parent ${item.parent}`,
          itemId: item.id,
        });
      }
    }
    if (!Object.hasOwn(snapshot.details, item.id)) {
      issues.push({
        code: 'MISSING_DETAIL',
        message: `Item ${item.id} is missing its detail entry`,
        itemId: item.id,
      });
    } else {
      const det = snapshot.details[item.id];
      if (!det || typeof det !== 'object' || Array.isArray(det)) {
        issues.push({ code: 'DETAIL_SHAPE', message: `Detail for ${item.id} must be an object`, itemId: item.id });
      } else {
        if (!Array.isArray(det.labels) || !det.labels.every((l) => l === null || typeof l === 'string')) {
          issues.push({ code: 'DETAIL_LABELS', message: `Detail labels for ${item.id} must be Array<string | null>`, itemId: item.id });
        }
        if (!Array.isArray(det.comments)) {
          issues.push({ code: 'DETAIL_COMMENTS', message: `Detail comments for ${item.id} must be an array`, itemId: item.id });
        }
        if (!Array.isArray(det.events)) {
          issues.push({ code: 'DETAIL_EVENTS', message: `Detail events for ${item.id} must be an array`, itemId: item.id });
        }
      }
    }
  }

  return issues;
}
