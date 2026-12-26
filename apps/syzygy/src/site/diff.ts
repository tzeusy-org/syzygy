// `syzygy site diff <outA> <outB>`: compare two validated Syzygy site captures across
// all three surfaces (entities, facts, links) and all four contract gap metrics without
// ever collapsing `unknown` into `0`.
import * as path from 'node:path';
import { resolvePathIntent } from '../path-intent.js';
import {
  SURFACES,
  computeGaps,
  readBoundedJsonFile,
  unwrapFact,
  validateCaptureRecord,
  validateSurfaceRecord,
  type CaptureRecord,
  type GapKey,
  type SurfaceEntity,
  type SurfaceLink,
  type SurfaceName,
  type SurfaceRecord,
} from './contract.js';

interface EntitySummary {
  readonly id: string;
  readonly title: string;
}

interface ChangedEntitySummary {
  readonly id: string;
  readonly title: string;
  readonly changes: readonly string[];
}

interface LinkSummary {
  readonly from: string;
  readonly relation: string;
  readonly to: string;
  readonly label: string;
}

interface ChangedLinkSummary {
  readonly from: string;
  readonly relation: string;
  readonly to: string;
  readonly beforeLabel: string;
  readonly afterLabel: string;
  readonly changes: readonly string[];
}

interface SurfaceDiff {
  readonly added: readonly EntitySummary[];
  readonly removed: readonly EntitySummary[];
  readonly changed: readonly ChangedEntitySummary[];
  readonly addedLinks: readonly LinkSummary[];
  readonly removedLinks: readonly LinkSummary[];
  readonly changedLinks: readonly ChangedLinkSummary[];
}

interface GapDiff {
  readonly key: GapKey;
  readonly label: string;
  readonly beforeCount: number | 'unknown';
  readonly beforeTotal: number | 'unknown';
  readonly afterCount: number | 'unknown';
  readonly afterTotal: number | 'unknown';
  readonly countDelta: number | 'unknown';
}

export type DiffSitesResult =
  | {
      readonly ok: true;
      readonly outA: string;
      readonly outB: string;
      readonly sameProject: boolean;
      readonly projectA: CaptureRecord['project'];
      readonly projectB: CaptureRecord['project'];
      readonly revisionA: string | null;
      readonly revisionB: string | null;
      readonly capturedAtA: string;
      readonly capturedAtB: string;
      readonly uncommittedDelta: number | null;
      readonly behindRemote: {
        readonly before: number | 'unknown' | null;
        readonly after: number | 'unknown' | null;
        readonly delta: number | 'unknown' | null;
      };
      readonly surfaces: Readonly<Record<SurfaceName, SurfaceDiff>>;
      readonly gaps: readonly GapDiff[];
    }
  | {
      readonly ok: false;
      readonly exitCode: 2;
      readonly error: string;
    };

interface LoadedSite {
  readonly outReal: string;
  readonly capture: CaptureRecord;
  readonly surfaces: Readonly<Record<SurfaceName, SurfaceRecord>>;
}

function loadValidatedSite(
  outDir: string,
  label: string,
): { readonly ok: true; readonly site: LoadedSite } | { readonly ok: false; readonly exitCode: 2; readonly error: string } {
  const intent = resolvePathIntent(path.resolve(outDir));
  if (!intent.resolved) {
    return {
      ok: false,
      exitCode: 2,
      error: `${label} output directory cannot be resolved (${intent.reason}): ${intent.detail}`,
    };
  }
  const outReal = intent.realPath;
  const captureRaw = readBoundedJsonFile(path.join(outReal, 'data', 'capture.json'));
  if (!captureRaw.ok) {
    return { ok: false, exitCode: 2, error: `${label}: ${captureRaw.error}` };
  }
  const captureVal = validateCaptureRecord(captureRaw.data);
  if (!captureVal.ok) {
    return { ok: false, exitCode: 2, error: `${label} capture.json invalid: ${captureVal.errors.join('; ')}` };
  }
  const capture = captureVal.value;

  const surfaceRecords: Partial<Record<SurfaceName, SurfaceRecord>> = {};
  for (const surface of SURFACES) {
    const raw = readBoundedJsonFile(path.join(outReal, 'data', `${surface}.json`));
    if (!raw.ok) {
      return { ok: false, exitCode: 2, error: `${label}: ${raw.error}` };
    }
    const validated = validateSurfaceRecord(raw.data, surface);
    if (!validated.ok) {
      return { ok: false, exitCode: 2, error: `${label} ${surface}.json invalid: ${validated.errors.join('; ')}` };
    }
    if (validated.value.revision !== capture.revision) {
      return {
        ok: false,
        exitCode: 2,
        error: `${label} ${surface}.json revision ${JSON.stringify(validated.value.revision)} does not match capture.revision ${JSON.stringify(capture.revision)}`,
      };
    }
    surfaceRecords[surface] = validated.value;
  }

  return {
    ok: true,
    site: {
      outReal,
      capture,
      surfaces: {
        polaris: surfaceRecords.polaris!,
        orrery: surfaceRecords.orrery!,
        trajectory: surfaceRecords.trajectory!,
      },
    },
  };
}

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(',')}]`;
  }
  const obj = value as Readonly<Record<string, unknown>>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableSerialize(obj[k])}`).join(',')}}`;
}

function formatFactDisplay(value: unknown): string {
  const unwrapped = unwrapFact(value);
  if (unwrapped === undefined) return 'absent';
  if (typeof unwrapped === 'string') return JSON.stringify(unwrapped);
  return stableSerialize(unwrapped);
}

function diffEntity(before: SurfaceEntity, after: SurfaceEntity): readonly string[] {
  const changes: string[] = [];
  if (before.title !== after.title) {
    changes.push(`title: ${JSON.stringify(before.title)} -> ${JSON.stringify(after.title)}`);
  }
  if (before.label !== after.label) {
    changes.push(`label: ${before.label} -> ${after.label}`);
  }
  const factKeys = [...new Set([...Object.keys(before.facts), ...Object.keys(after.facts)])].sort();
  for (const key of factKeys) {
    const aVal = before.facts[key];
    const bVal = after.facts[key];
    if (stableSerialize(aVal) === stableSerialize(bVal)) continue;
    const aDisp = formatFactDisplay(aVal);
    const bDisp = formatFactDisplay(bVal);
    if (aDisp !== bDisp) {
      changes.push(`fact.${key}: ${aDisp} -> ${bDisp}`);
    } else {
      changes.push(`fact.${key}: metadata changed`);
    }
  }
  return changes;
}

function linkKey(link: SurfaceLink): string {
  return `${link.from}\0${link.relation}\0${link.to}`;
}

function compareLinks(
  a: { readonly from: string; readonly relation: string; readonly to: string },
  b: { readonly from: string; readonly relation: string; readonly to: string },
): number {
  if (a.from !== b.from) return a.from < b.from ? -1 : 1;
  if (a.relation !== b.relation) return a.relation < b.relation ? -1 : 1;
  return a.to < b.to ? -1 : a.to > b.to ? 1 : 0;
}

function diffSurface(before: SurfaceRecord, after: SurfaceRecord): SurfaceDiff {
  const beforeMap = new Map(before.entities.map((e) => [e.id, e]));
  const afterMap = new Map(after.entities.map((e) => [e.id, e]));

  const added: EntitySummary[] = [];
  const removed: EntitySummary[] = [];
  const changed: ChangedEntitySummary[] = [];

  for (const entity of after.entities) {
    if (!beforeMap.has(entity.id)) {
      added.push({ id: entity.id, title: entity.title });
    }
  }
  for (const entity of before.entities) {
    const next = afterMap.get(entity.id);
    if (next === undefined) {
      removed.push({ id: entity.id, title: entity.title });
    } else {
      const entityChanges = diffEntity(entity, next);
      if (entityChanges.length > 0) {
        changed.push({ id: entity.id, title: next.title, changes: entityChanges });
      }
    }
  }

  added.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  removed.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  changed.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const beforeLinkMap = new Map(before.links.map((l) => [linkKey(l), l]));
  const afterLinkMap = new Map(after.links.map((l) => [linkKey(l), l]));

  const addedLinks: LinkSummary[] = [];
  const removedLinks: LinkSummary[] = [];
  const changedLinks: ChangedLinkSummary[] = [];

  for (const [key, link] of afterLinkMap) {
    if (!beforeLinkMap.has(key)) {
      addedLinks.push({ from: link.from, relation: link.relation, to: link.to, label: link.label });
    }
  }
  for (const [key, beforeLink] of beforeLinkMap) {
    const afterLink = afterLinkMap.get(key);
    if (afterLink === undefined) {
      removedLinks.push({
        from: beforeLink.from,
        relation: beforeLink.relation,
        to: beforeLink.to,
        label: beforeLink.label,
      });
    } else {
      const linkChanges: string[] = [];
      if (beforeLink.label !== afterLink.label) {
        linkChanges.push(`label: ${beforeLink.label} -> ${afterLink.label}`);
      }
      if ((beforeLink.why ?? '') !== (afterLink.why ?? '')) {
        linkChanges.push(`why: ${JSON.stringify(beforeLink.why ?? '')} -> ${JSON.stringify(afterLink.why ?? '')}`);
      }
      if (linkChanges.length > 0) {
        changedLinks.push({
          from: beforeLink.from,
          relation: beforeLink.relation,
          to: beforeLink.to,
          beforeLabel: beforeLink.label,
          afterLabel: afterLink.label,
          changes: linkChanges,
        });
      }
    }
  }

  addedLinks.sort(compareLinks);
  removedLinks.sort(compareLinks);
  changedLinks.sort(compareLinks);

  return { added, removed, changed, addedLinks, removedLinks, changedLinks };
}

function canonicalProjectPath(rawPath: string): string {
  const intent = resolvePathIntent(path.resolve(rawPath));
  return intent.resolved ? intent.realPath : path.resolve(rawPath);
}

/** Compare two Syzygy site output directories (`outA` before -> `outB` after). */
export function diffSites(outA: string, outB: string): DiffSitesResult {
  const loadedA = loadValidatedSite(outA, 'first site');
  if (!loadedA.ok) return loadedA;
  const loadedB = loadValidatedSite(outB, 'second site');
  if (!loadedB.ok) return loadedB;

  const siteA = loadedA.site;
  const siteB = loadedB.site;

  const sameProject =
    canonicalProjectPath(siteA.capture.project.path) === canonicalProjectPath(siteB.capture.project.path);

  const uncommittedDelta =
    typeof siteA.capture.uncommitted === 'number' && typeof siteB.capture.uncommitted === 'number'
      ? siteB.capture.uncommitted - siteA.capture.uncommitted
      : null;

  const behindBefore = siteA.capture.behindRemote;
  const behindAfter = siteB.capture.behindRemote;
  const behindDelta: number | 'unknown' | null =
    typeof behindBefore === 'number' && typeof behindAfter === 'number'
      ? behindAfter - behindBefore
      : behindBefore === 'unknown' || behindAfter === 'unknown'
        ? 'unknown'
        : null;

  const surfaces: Readonly<Record<SurfaceName, SurfaceDiff>> = {
    polaris: diffSurface(siteA.surfaces.polaris, siteB.surfaces.polaris),
    orrery: diffSurface(siteA.surfaces.orrery, siteB.surfaces.orrery),
    trajectory: diffSurface(siteA.surfaces.trajectory, siteB.surfaces.trajectory),
  };

  const gapsA = computeGaps(siteA.surfaces.polaris, siteA.surfaces.orrery, siteA.surfaces.trajectory);
  const gapsB = computeGaps(siteB.surfaces.polaris, siteB.surfaces.orrery, siteB.surfaces.trajectory);
  const gapsAByKey = new Map(gapsA.map((g) => [g.key, g]));

  const gaps: GapDiff[] = gapsB.map((afterGap) => {
    const beforeGap = gapsAByKey.get(afterGap.key)!;
    const countDelta: number | 'unknown' =
      typeof beforeGap.count === 'number' && typeof afterGap.count === 'number'
        ? afterGap.count - beforeGap.count
        : 'unknown';
    return {
      key: afterGap.key,
      label: afterGap.label,
      beforeCount: beforeGap.count,
      beforeTotal: beforeGap.total,
      afterCount: afterGap.count,
      afterTotal: afterGap.total,
      countDelta,
    };
  });

  return {
    ok: true,
    outA: siteA.outReal,
    outB: siteB.outReal,
    sameProject,
    projectA: siteA.capture.project,
    projectB: siteB.capture.project,
    revisionA: siteA.capture.revision,
    revisionB: siteB.capture.revision,
    capturedAtA: siteA.capture.capturedAt,
    capturedAtB: siteB.capture.capturedAt,
    uncommittedDelta,
    behindRemote: {
      before: behindBefore,
      after: behindAfter,
      delta: behindDelta,
    },
    surfaces,
    gaps,
  };
}
