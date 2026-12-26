import { TRAJECTORY_SCHEMA, type TrajectorySnapshot } from './types.js';

export interface ValidationIssue {
  code: string;
  message: string;
  itemId?: string;
}

export function validateSnapshot(snapshot: TrajectorySnapshot): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!snapshot || typeof snapshot !== 'object') {
    return [{ code: 'SHAPE', message: 'Snapshot must be a JSON object' }];
  }
  if (snapshot.schema !== TRAJECTORY_SCHEMA) {
    issues.push({ code: 'SCHEMA', message: `Expected schema ${TRAJECTORY_SCHEMA}, got ${String(snapshot.schema)}` });
  }
  if (!snapshot.project || typeof snapshot.project !== 'object' || !snapshot.project.name) {
    issues.push({ code: 'PROJECT_NAME', message: 'Missing project.name' });
  }
  if (typeof snapshot.at !== 'string' || !Number.isFinite(Date.parse(snapshot.at))) {
    issues.push({ code: 'CAPTURE_TIME', message: `Invalid snapshot.at timestamp: ${String(snapshot.at)}` });
  }
  if (!Array.isArray(snapshot.areas) || snapshot.areas.length === 0) {
    issues.push({ code: 'AREAS', message: 'snapshot.areas must be a non-empty array' });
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
    if (!item || typeof item !== 'object') {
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
    if (typeof item.created !== 'string' || !Number.isFinite(Date.parse(item.created))) {
      issues.push({ code: 'ITEM_CREATED', message: `Item ${item.id} has invalid created date`, itemId: item.id });
    }
    if (item.closed !== undefined && (typeof item.closed !== 'string' || !Number.isFinite(Date.parse(item.closed)))) {
      issues.push({ code: 'ITEM_CLOSED', message: `Item ${item.id} has invalid closed date`, itemId: item.id });
    }
    if (!Array.isArray(item.requires)) {
      issues.push({ code: 'REQUIRES_SHAPE', message: `Item ${item.id} requires must be an array`, itemId: item.id });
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
    if (item.parent && !ids.has(item.parent)) {
      issues.push({
        code: 'DANGLING_PARENT',
        message: `Item ${item.id} has unknown parent ${item.parent}`,
        itemId: item.id,
      });
    }
    if (!Object.hasOwn(snapshot.details, item.id)) {
      issues.push({
        code: 'MISSING_DETAIL',
        message: `Item ${item.id} is missing its detail entry`,
        itemId: item.id,
      });
    }
  }

  return issues;
}
