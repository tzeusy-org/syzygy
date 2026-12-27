import {
  compareStrictIsoTimestamps,
  HISTORY_SKIPPED_REASONS,
  isStrictIsoTimestamp,
  isTrackerUnavailable,
  TRAJECTORY_SCHEMA,
  type SourceStatus,
  type TrajectorySnapshot,
} from './types.js';

export interface ValidationIssue {
  code: string;
  message: string;
  itemId?: string;
}

const SOURCE_STATUSES = new Set<SourceStatus>(['read', 'partial', 'absent', 'unreadable', 'withheld', 'not-attempted']);
const GIT_STATUSES = new Set(['read', 'partial', 'absent', 'unreadable']);
const GIT_SHA_RE = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;
const HEX_64_RE = /^[0-9a-f]{64}$/u;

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
    if (snapshot.project.id !== undefined && (typeof snapshot.project.id !== 'string' || !HEX_64_RE.test(snapshot.project.id))) {
      issues.push({ code: 'PROJECT_ID', message: 'project.id must be a 64-character lowercase hex string when present' });
    }
    if (typeof snapshot.project.name !== 'string' || !snapshot.project.name.trim()) {
      issues.push({ code: 'PROJECT_NAME', message: 'Missing project.name' });
    }
    if (typeof snapshot.project.tracker !== 'string' || !snapshot.project.tracker.trim()) {
      issues.push({ code: 'PROJECT_TRACKER', message: 'Missing project.tracker' });
    }
    if (snapshot.project.repoUrl !== undefined && typeof snapshot.project.repoUrl !== 'string') {
      issues.push({ code: 'PROJECT_REPO_URL', message: 'project.repoUrl must be a string when present' });
    }
  }
  if (typeof snapshot.sha !== 'string' || (snapshot.sha !== '' && !GIT_SHA_RE.test(snapshot.sha))) {
    issues.push({ code: 'SHA', message: 'snapshot.sha must be an empty string or a valid 40/64-char hex Git SHA' });
  }
  if (snapshot.priorHead !== undefined && (typeof snapshot.priorHead !== 'string' || !GIT_SHA_RE.test(snapshot.priorHead))) {
    issues.push({ code: 'PRIOR_HEAD', message: 'snapshot.priorHead must be a valid 40/64-char hex Git SHA when present' });
  }
  if (!isStrictIsoTimestamp(snapshot.at)) {
    issues.push({ code: 'CAPTURE_TIME', message: 'Invalid snapshot.at timestamp' });
  }
  if (snapshot.previous !== undefined) {
    if (!isStrictIsoTimestamp(snapshot.previous)) {
      issues.push({ code: 'PREVIOUS_TIME', message: 'Invalid snapshot.previous timestamp' });
    } else if (isStrictIsoTimestamp(snapshot.at) && compareStrictIsoTimestamps(snapshot.previous, snapshot.at) > 0) {
      issues.push({ code: 'PREVIOUS_AFTER_CAPTURE', message: 'snapshot.previous cannot be later than snapshot.at' });
    }
  }
  if (
    snapshot.priorUnfinishedCount !== undefined &&
    (!Number.isInteger(snapshot.priorUnfinishedCount) || snapshot.priorUnfinishedCount < 0)
  ) {
    issues.push({ code: 'PRIOR_UNFINISHED', message: 'snapshot.priorUnfinishedCount must be a non-negative integer' });
  }
  if (snapshot.priorUnfinishedBasis !== undefined && snapshot.priorUnfinishedBasis !== 'confirmed-live-v2') {
    issues.push({
      code: 'PRIOR_UNFINISHED_BASIS',
      message: 'snapshot.priorUnfinishedBasis must be "confirmed-live-v2" when present',
    });
  }
  if (snapshot.digest !== undefined && (typeof snapshot.digest !== 'string' || !HEX_64_RE.test(snapshot.digest))) {
    issues.push({ code: 'DIGEST', message: 'snapshot.digest must be a 64-character lowercase hex SHA-256 string when present' });
  }
  if (!Array.isArray(snapshot.areas) || snapshot.areas.length === 0 || !snapshot.areas.every((a) => typeof a === 'string')) {
    issues.push({ code: 'AREAS', message: 'snapshot.areas must be a non-empty array of strings' });
  }
  if (!snapshot.gitrefs || typeof snapshot.gitrefs !== 'object' || Array.isArray(snapshot.gitrefs)) {
    issues.push({ code: 'GITREFS', message: 'snapshot.gitrefs must be an object' });
  } else {
    for (const [sha, ref] of Object.entries(snapshot.gitrefs)) {
      if (!GIT_SHA_RE.test(sha)) {
        issues.push({ code: 'GITREF_SHA', message: 'snapshot.gitrefs contains an invalid commit SHA key' });
        break;
      }
      if (!ref || typeof ref !== 'object' || Array.isArray(ref) || !isStrictIsoTimestamp(ref.time)) {
        issues.push({ code: 'GITREF_SHAPE', message: `Invalid gitref entry for ${sha}` });
        break;
      }
    }
  }
  if (snapshot.recentCommits !== undefined) {
    if (!Array.isArray(snapshot.recentCommits)) {
      issues.push({ code: 'RECENT_COMMITS', message: 'snapshot.recentCommits must be an array when present' });
    } else {
      for (const rc of snapshot.recentCommits) {
        if (!rc || typeof rc !== 'object' || Array.isArray(rc) || typeof rc.sha !== 'string' || !GIT_SHA_RE.test(rc.sha) || !isStrictIsoTimestamp(rc.time)) {
          issues.push({ code: 'RECENT_COMMIT_SHAPE', message: 'snapshot.recentCommits entries must be objects with valid sha and time' });
          break;
        }
      }
    }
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
    if (c.trackerReason !== undefined && typeof c.trackerReason !== 'string') {
      issues.push({ code: 'COVERAGE_REASON', message: 'coverage.trackerReason must be a string when present' });
    }
    if (c.gitReason !== undefined && typeof c.gitReason !== 'string') {
      issues.push({ code: 'COVERAGE_REASON', message: 'coverage.gitReason must be a string when present' });
    }
    if (typeof c.populationComplete !== 'boolean') {
      issues.push({ code: 'COVERAGE_POPULATION', message: 'coverage.populationComplete must be a boolean' });
    } else if (c.populationComplete && (isTrackerUnavailable(c.trackerStatus) || snapshot.project?.tracker === 'git-only')) {
      issues.push({ code: 'COVERAGE_CONTRADICTION', message: 'Unavailable or git-only tracker cannot claim populationComplete=true' });
    }
    if (typeof c.dependenciesCollected !== 'boolean') {
      issues.push({ code: 'COVERAGE_DEPS', message: 'coverage.dependenciesCollected must be a boolean' });
    }
    if (typeof c.historyCollected !== 'boolean') {
      issues.push({ code: 'COVERAGE_HISTORY', message: 'coverage.historyCollected must be a boolean' });
    }
    if (c.historySkippedReason !== undefined) {
      if (typeof c.historySkippedReason !== 'string' || !HISTORY_SKIPPED_REASONS.has(c.historySkippedReason)) {
        issues.push({ code: 'COVERAGE_HISTORY', message: `Invalid coverage.historySkippedReason: ${String(c.historySkippedReason)}` });
      } else if (c.historyCollected === true) {
        issues.push({ code: 'COVERAGE_HISTORY', message: 'coverage.historySkippedReason cannot be set when historyCollected=true' });
      }
    }
    for (const key of ['totalCommitsScanned', 'commitsMatchingItems', 'itemsWithCommits', 'totalItems', 'withheldFields', 'withheldTitles', 'unresolvedRequiresCount'] as const) {
      const val = c[key];
      if (!Number.isInteger(val) || val < 0) {
        issues.push({ code: 'COVERAGE_COUNT', message: `coverage.${key} must be a non-negative integer` });
      }
    }
    if (c.withheldCommitSubjects !== undefined && (!Number.isInteger(c.withheldCommitSubjects) || c.withheldCommitSubjects < 0)) {
      issues.push({ code: 'COVERAGE_COUNT', message: 'coverage.withheldCommitSubjects must be a non-negative integer when present' });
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
  const gitrefsObj = snapshot.gitrefs && typeof snapshot.gitrefs === 'object' && !Array.isArray(snapshot.gitrefs)
    ? snapshot.gitrefs
    : {};
  let sumItemUnresolved = 0;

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
    if (item.titleWithheld && item.name !== 'Title withheld') {
      issues.push({ code: 'TITLE_WITHHELD_TEXT', message: `Item ${item.id} has titleWithheld=true but non-canonical name`, itemId: item.id });
    }
    if (typeof item.kind !== 'string' || !item.kind) {
      issues.push({ code: 'ITEM_KIND', message: `Item ${item.id} missing kind`, itemId: item.id });
    }
    if (typeof item.status !== 'string' || !item.status) {
      issues.push({ code: 'ITEM_STATUS', message: `Item ${item.id} missing status`, itemId: item.id });
    }
    if (item.priority !== null && (typeof item.priority !== 'number' || !Number.isInteger(item.priority) || item.priority < 0 || item.priority > 9999)) {
      issues.push({ code: 'ITEM_PRIORITY', message: `Item ${item.id} has invalid priority ${String(item.priority)}`, itemId: item.id });
    }
    if (item.ready !== null && typeof item.ready !== 'boolean') {
      issues.push({ code: 'ITEM_READY', message: `Item ${item.id} ready must be boolean or null`, itemId: item.id });
    }
    if (item.closed !== undefined && item.status !== 'closed') {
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
    if (item.created !== null && !isStrictIsoTimestamp(item.created)) {
      issues.push({ code: 'ITEM_CREATED', message: `Item ${item.id} has invalid created date`, itemId: item.id });
    }
    if (item.updated !== undefined && !isStrictIsoTimestamp(item.updated)) {
      issues.push({ code: 'ITEM_UPDATED', message: `Item ${item.id} has invalid updated date`, itemId: item.id });
    }
    if (item.closed !== undefined && !isStrictIsoTimestamp(item.closed)) {
      issues.push({ code: 'ITEM_CLOSED', message: `Item ${item.id} has invalid closed date`, itemId: item.id });
    }
    if (item.defer !== undefined && !isStrictIsoTimestamp(item.defer)) {
      issues.push({ code: 'ITEM_DEFER', message: `Item ${item.id} has invalid defer date`, itemId: item.id });
    }
    if (item.due !== undefined && !isStrictIsoTimestamp(item.due)) {
      issues.push({ code: 'ITEM_DUE', message: `Item ${item.id} has invalid due date`, itemId: item.id });
    }
    if (!Array.isArray(item.requires) || !item.requires.every((r) => typeof r === 'string')) {
      issues.push({ code: 'REQUIRES_SHAPE', message: `Item ${item.id} requires must be an array of strings`, itemId: item.id });
    }
    if (item.unresolvedRequires !== undefined) {
      if (!Number.isInteger(item.unresolvedRequires) || item.unresolvedRequires < 0) {
        issues.push({ code: 'UNRESOLVED_REQUIRES', message: `Item ${item.id} unresolvedRequires must be a non-negative integer`, itemId: item.id });
      } else {
        sumItemUnresolved += item.unresolvedRequires;
      }
    }
    if (!Array.isArray(item.refs) || !item.refs.every((r) => typeof r === 'string')) {
      issues.push({ code: 'REFS_SHAPE', message: `Item ${item.id} refs must be an array of strings`, itemId: item.id });
    } else {
      for (const ref of item.refs) {
        if (!Object.hasOwn(gitrefsObj, ref) || !gitrefsObj[ref] || typeof gitrefsObj[ref] !== 'object') {
          issues.push({ code: 'DANGLING_GITREF', message: `Item ${item.id} references missing gitref ${ref}`, itemId: item.id });
        }
      }
    }
  }

  for (const item of snapshot.items) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string') continue;
    if (Array.isArray(item.requires)) {
      for (const reqId of item.requires) {
        if (reqId === item.id) {
          issues.push({ code: 'SELF_REQUIRES', message: `Item ${item.id} cannot require itself`, itemId: item.id });
        } else if (!ids.has(reqId)) {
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
        if (det.started !== undefined && !isStrictIsoTimestamp(det.started)) {
          issues.push({ code: 'DETAIL_STARTED', message: `Detail started date for ${item.id} is invalid`, itemId: item.id });
        }
        if (!Array.isArray(det.labels) || !det.labels.every((l) => l === null || typeof l === 'string')) {
          issues.push({ code: 'DETAIL_LABELS', message: `Detail labels for ${item.id} must be Array<string | null>`, itemId: item.id });
        }
        if (det.assignees !== undefined && (!Array.isArray(det.assignees) || !det.assignees.every((a) => a === null || typeof a === 'string'))) {
          issues.push({ code: 'DETAIL_ASSIGNEES', message: `Detail assignees for ${item.id} must be Array<string | null> when present`, itemId: item.id });
        }
        if (
          !Array.isArray(det.comments) ||
          !det.comments.every(
            (c) =>
              Boolean(c) &&
              typeof c === 'object' &&
              !Array.isArray(c) &&
              (c.time === null || isStrictIsoTimestamp(c.time)),
          )
        ) {
          issues.push({ code: 'DETAIL_COMMENTS', message: `Detail comments for ${item.id} must be an array of valid comment objects`, itemId: item.id });
        }
        if (
          !Array.isArray(det.events) ||
          !det.events.every(
            (e) =>
              Boolean(e) &&
              typeof e === 'object' &&
              !Array.isArray(e) &&
              typeof e.type === 'string' &&
              e.type.trim().length > 0 &&
              (e.time === null || isStrictIsoTimestamp(e.time)),
          )
        ) {
          issues.push({ code: 'DETAIL_EVENTS', message: `Detail events for ${item.id} must be an array of valid event objects`, itemId: item.id });
        }
      }
    }
  }

  if (snapshot.coverage && typeof snapshot.coverage === 'object' && !Array.isArray(snapshot.coverage)) {
    const c = snapshot.coverage;
    if (isTrackerUnavailable(c.trackerStatus) && snapshot.items.length > 0) {
      issues.push({
        code: 'COVERAGE_CONTRADICTION',
        message: `Unavailable tracker (${c.trackerStatus}) cannot contain ${snapshot.items.length} work item(s)`,
      });
    }
    if (Number.isInteger(c.totalItems) && c.totalItems !== snapshot.items.length) {
      issues.push({ code: 'COVERAGE_TOTAL_MISMATCH', message: `coverage.totalItems (${c.totalItems}) does not match items.length (${snapshot.items.length})` });
    }
    const actualWithCommits = snapshot.items.filter((i) => Array.isArray(i?.refs) && i.refs.length > 0).length;
    if (Number.isInteger(c.itemsWithCommits) && c.itemsWithCommits !== actualWithCommits) {
      issues.push({ code: 'COVERAGE_COMMITS_ITEMS', message: `coverage.itemsWithCommits (${c.itemsWithCommits}) does not match items with refs (${actualWithCommits})` });
    }
    const actualGitrefs = Object.keys(gitrefsObj).length;
    if (Number.isInteger(c.commitsMatchingItems) && c.commitsMatchingItems !== actualGitrefs) {
      issues.push({ code: 'COVERAGE_COMMITS_MATCHED', message: `coverage.commitsMatchingItems (${c.commitsMatchingItems}) does not match gitrefs count (${actualGitrefs})` });
    }
    if (Number.isInteger(c.unresolvedRequiresCount) && c.unresolvedRequiresCount !== sumItemUnresolved) {
      issues.push({
        code: 'COVERAGE_UNRESOLVED_MISMATCH',
        message: `coverage.unresolvedRequiresCount (${c.unresolvedRequiresCount}) does not match item unresolvedRequires sum (${sumItemUnresolved})`,
      });
    }
  }

  return issues;
}
