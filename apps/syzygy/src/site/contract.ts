// Site contract types, runtime validators, gap computation, and atomic file I/O
// implementing `.agents/skills/syzygy/references/site-contract.md` (contract: 1).
import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { isRecord } from '@syzygy/support';

export const SITE_CONTRACT_VERSION = 1 as const;
export const SURFACES = ['polaris', 'orrery', 'trajectory'] as const;
export const LABELS = ['observed', 'inferred', 'unknown'] as const;
export const SOURCE_STATUSES = ['read', 'partial', 'absent', 'unreadable', 'withheld', 'not-attempted'] as const;
export const OWNER_RULING_TRACKED_READS = 'OWNER-RULING-SYZYGY-SKILL-TRACKED-READS-2026-12-25';

export type SurfaceName = (typeof SURFACES)[number];
export type EpistemicLabel = (typeof LABELS)[number];
type SourceStatus = (typeof SOURCE_STATUSES)[number];

export interface CaptureRecord {
  readonly contract: 1;
  readonly project: {
    readonly name: string;
    readonly path: string;
    readonly kind: 'git' | 'folder';
  };
  readonly revision: string | null;
  readonly uncommitted: number | null;
  readonly behindRemote: number | 'unknown' | null;
  readonly capturedAt: string;
  readonly madeBy: {
    readonly tool: string;
    readonly provider: string;
  };
}

export interface SurfaceSource {
  readonly id: string;
  readonly locator: string;
  readonly status: SourceStatus | string;
  readonly reason?: string;
  readonly readAt?: string;
  readonly sha256?: string;
}

interface SurfaceHeadline {
  readonly text: string;
  readonly label: EpistemicLabel | string;
  readonly sources?: readonly string[];
  readonly reason?: string;
}

interface SurfaceCoverage {
  readonly shown: number;
  readonly total: number | null;
  readonly rule: string;
  readonly leftOut?: readonly { readonly what: string; readonly why: string }[];
}

export interface SurfaceEntity {
  readonly id: string;
  readonly title: string;
  readonly label: EpistemicLabel | string;
  readonly sources?: readonly string[];
  readonly reason?: string;
  readonly facts: Readonly<Record<string, unknown>>;
}

export interface SurfaceLink {
  readonly from: string;
  readonly relation: string;
  readonly to: string;
  readonly label: EpistemicLabel | string;
  readonly sources?: readonly string[];
  readonly why?: string;
  readonly reason?: string;
}

interface SurfaceDisagreement {
  readonly text: string;
  readonly sources: readonly string[];
}

interface SurfaceUnknown {
  readonly question: string;
  readonly reason: string;
}

export interface SurfaceRecord {
  readonly contract: 1;
  readonly surface: SurfaceName;
  readonly revision: string | null;
  readonly headline: SurfaceHeadline;
  readonly sources: readonly SurfaceSource[];
  readonly coverage: SurfaceCoverage;
  readonly entities: readonly SurfaceEntity[];
  readonly links: readonly SurfaceLink[];
  readonly disagreements: readonly SurfaceDisagreement[];
  readonly unknowns: readonly SurfaceUnknown[];
}

export type GapKey =
  | 'goals-without-parts'
  | 'goals-without-open-work'
  | 'parts-without-goals'
  | 'open-work-without-goals';

interface GapItem {
  readonly id: string;
  readonly title: string;
  readonly surface: SurfaceName;
}

export interface GapMetric {
  readonly key: GapKey;
  readonly label: string;
  readonly count: number | 'unknown';
  readonly total: number | 'unknown';
  readonly share: number | null;
  readonly unknownReason?: string;
  readonly listedApartCount: number;
  readonly listedApartNote: string;
  readonly items: readonly GapItem[];
}

export interface ContractCheckItem {
  readonly id: number;
  readonly name: string;
  readonly passed: boolean;
  readonly checked: number;
  readonly detail: string;
  readonly failures: readonly string[];
}

export interface ContractCheckResult {
  readonly passed: boolean;
  readonly outDir: string;
  readonly checks: readonly ContractCheckItem[];
}

type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly string[] };

const COMMIT_HEX = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;
const ACTIVE_GOAL_KINDS = new Set(['outcome', 'capability']);
const PRODUCT_PART_KINDS = new Set(['app', 'package', 'service']);
const CLOSED_WORK_STATES = new Set(['closed', 'deferred']);
const SAFE_ID_CHAR_RE = /^[A-Za-z0-9._~/:-]$/u;
const DEFAULT_MAX_JSON_BYTES = 32 * 1024 * 1024;

function toWellFormedString(raw: string): string {
  const maybe = (raw as string & { toWellFormed?: () => string }).toWellFormed;
  if (typeof maybe === 'function') return maybe.call(raw);
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < raw.length ? raw.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += raw[i]! + raw[i + 1]!;
        i += 1;
      } else {
        out += '\uFFFD';
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      out += '\uFFFD';
    } else {
      out += raw[i]!;
    }
  }
  return out;
}

/** Percent-encode characters outside `[A-Za-z0-9._~/:-]` with surrogate-safe well-formedness per site-contract.md. */
export function encodeContractSegment(raw: string): string {
  const wellFormed = toWellFormedString(raw);
  let out = '';
  for (const ch of wellFormed) {
    out += SAFE_ID_CHAR_RE.test(ch) ? ch : encodeURIComponent(ch);
  }
  return out;
}

/** Read and parse a regular JSON file up to `maxBytes` (default 32 MiB). */
export function readBoundedJsonFile(
  filePath: string,
  maxBytes = DEFAULT_MAX_JSON_BYTES,
): { readonly ok: true; readonly data: unknown } | { readonly ok: false; readonly error: string } {
  let stats: fs.Stats;
  try {
    stats = fs.statSync(filePath);
  } catch (cause) {
    return { ok: false, error: `cannot inspect ${filePath} (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})` };
  }
  if (!stats.isFile()) {
    return { ok: false, error: `${filePath} is not a regular file` };
  }
  if (stats.size > maxBytes) {
    return { ok: false, error: `${filePath} exceeds the ${maxBytes} byte read limit` };
  }
  let text: string;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (cause) {
    return { ok: false, error: `cannot read ${filePath} (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})` };
  }
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch (cause) {
    return { ok: false, error: `invalid JSON in ${filePath}: ${cause instanceof Error ? cause.message : String(cause)}` };
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

/** Whether `inner`, a resolved path, equals `outer` or lies inside it. */
export function isWithinPath(outer: string, inner: string): boolean {
  const rel = path.relative(outer, inner);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** Unwrap a fact that may be either a bare value or `{ value, label, sources }` per site-contract.md. */
export function unwrapFact(value: unknown): unknown {
  if (isRecord(value) && 'value' in value) return value.value;
  return value;
}

/** Active goal: kind `outcome` or `capability`, standing !== `retired`. */
export function isActiveGoal(entity: SurfaceEntity): boolean {
  const kind = unwrapFact(entity.facts['kind']);
  const standing = unwrapFact(entity.facts['standing']);
  return typeof kind === 'string' && ACTIVE_GOAL_KINDS.has(kind) && standing !== 'retired';
}

function isProductPart(entity: SurfaceEntity): boolean {
  const kind = unwrapFact(entity.facts['kind']);
  return typeof kind === 'string' && PRODUCT_PART_KINDS.has(kind);
}

function isOpenWork(entity: SurfaceEntity): boolean {
  const state = unwrapFact(entity.facts['state']);
  return !(typeof state === 'string' && CLOSED_WORK_STATES.has(state));
}

/** Validate `capture.json` against contract version 1. */
export function validateCaptureRecord(raw: unknown): ValidationResult<CaptureRecord> {
  const errors: string[] = [];
  if (!isRecord(raw)) return { ok: false, errors: ['capture.json must be a JSON object'] };
  if (raw['contract'] !== SITE_CONTRACT_VERSION) errors.push(`capture.contract must be ${SITE_CONTRACT_VERSION}`);
  const project = raw['project'];
  let kind: 'git' | 'folder' | undefined;
  if (!isRecord(project)) {
    errors.push('capture.project must be an object');
  } else {
    if (!isNonEmptyString(project['name'])) errors.push('capture.project.name must be a non-empty string');
    if (!isNonEmptyString(project['path'])) errors.push('capture.project.path must be a non-empty string');
    if (project['kind'] !== 'git' && project['kind'] !== 'folder') {
      errors.push('capture.project.kind must be "git" or "folder"');
    } else {
      kind = project['kind'];
    }
  }
  const revision = raw['revision'];
  const uncommitted = raw['uncommitted'];
  const behindRemote = raw['behindRemote'];
  if (kind === 'folder') {
    if (revision !== null) errors.push('capture.revision must be null for kind "folder"');
    if (uncommitted !== null) errors.push('capture.uncommitted must be null for kind "folder"');
    if (behindRemote !== null) errors.push('capture.behindRemote must be null for kind "folder"');
  } else if (kind === 'git') {
    if (typeof revision !== 'string' || !COMMIT_HEX.test(revision)) {
      errors.push('capture.revision must be a full 40-hex (or 64-hex) Git commit SHA');
    }
    if (!isNonNegativeInt(uncommitted)) {
      errors.push('capture.uncommitted must be a non-negative integer for kind "git"');
    }
    if (behindRemote !== 'unknown' && !isNonNegativeInt(behindRemote)) {
      errors.push('capture.behindRemote must be a non-negative integer or "unknown" for kind "git"');
    }
  }
  if (!isNonEmptyString(raw['capturedAt'])) errors.push('capture.capturedAt must be a non-empty ISO timestamp string');
  const madeBy = raw['madeBy'];
  if (!isRecord(madeBy)) {
    errors.push('capture.madeBy must be an object');
  } else {
    if (!isNonEmptyString(madeBy['tool'])) errors.push('capture.madeBy.tool must be a non-empty string');
    if (!isNonEmptyString(madeBy['provider'])) errors.push('capture.madeBy.provider must be a non-empty string');
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: raw as unknown as CaptureRecord };
}

/** Validate the structural contract of a surface JSON file (`polaris.json`, `orrery.json`, `trajectory.json`).
 * Epistemic label companion fields, source-ref resolution, and cross-surface link semantics are checked
 * separately by Check 2 and Check 5 so each check reports its own failures cleanly. */
export function validateSurfaceRecord(raw: unknown, expectedSurface?: SurfaceName): ValidationResult<SurfaceRecord> {
  const errors: string[] = [];
  if (!isRecord(raw)) return { ok: false, errors: ['surface record must be a JSON object'] };
  if (raw['contract'] !== SITE_CONTRACT_VERSION) errors.push(`surface.contract must be ${SITE_CONTRACT_VERSION}`);
  const surface = raw['surface'];
  if (typeof surface !== 'string' || !(SURFACES as readonly string[]).includes(surface)) {
    errors.push(`surface.surface must be one of ${SURFACES.join(', ')}`);
  } else if (expectedSurface !== undefined && surface !== expectedSurface) {
    errors.push(`surface.surface must be ${JSON.stringify(expectedSurface)}, got ${JSON.stringify(surface)}`);
  }
  const revision = raw['revision'];
  if (revision !== null && !isNonEmptyString(revision)) {
    errors.push('surface.revision must be null or a non-empty commit string');
  }
  const headline = raw['headline'];
  if (!isRecord(headline)) {
    errors.push('surface.headline must be an object');
  } else {
    if (!isNonEmptyString(headline['text'])) errors.push('surface.headline.text must be a non-empty string');
    if (typeof headline['label'] !== 'string') errors.push('surface.headline.label must be a string');
    if (headline['sources'] !== undefined && !isStringArray(headline['sources'])) {
      errors.push('surface.headline.sources must be an array of strings when present');
    }
  }
  const sources = raw['sources'];
  if (!Array.isArray(sources)) {
    errors.push('surface.sources must be an array');
  } else {
    sources.forEach((entry, index) => {
      if (!isRecord(entry)) {
        errors.push(`surface.sources[${index}] must be an object`);
        return;
      }
      if (!isNonEmptyString(entry['id'])) errors.push(`surface.sources[${index}].id must be a non-empty string`);
      if (!isNonEmptyString(entry['locator'])) errors.push(`surface.sources[${index}].locator must be a non-empty string`);
      if (typeof entry['status'] !== 'string') errors.push(`surface.sources[${index}].status must be a string`);
    });
  }
  const coverage = raw['coverage'];
  if (!isRecord(coverage)) {
    errors.push('surface.coverage must be an object');
  } else {
    if (!isNonNegativeInt(coverage['shown'])) errors.push('surface.coverage.shown must be a non-negative integer');
    if (coverage['total'] !== null && !isNonNegativeInt(coverage['total'])) {
      errors.push('surface.coverage.total must be null or a non-negative integer');
    }
    if (!isNonEmptyString(coverage['rule'])) errors.push('surface.coverage.rule must be a non-empty string');
    if (coverage['leftOut'] !== undefined) {
      if (!Array.isArray(coverage['leftOut'])) {
        errors.push('surface.coverage.leftOut must be an array when present');
      } else {
        coverage['leftOut'].forEach((item, index) => {
          if (!isRecord(item) || !isNonEmptyString(item['what']) || !isNonEmptyString(item['why'])) {
            errors.push(`surface.coverage.leftOut[${index}] must have non-empty string "what" and "why"`);
          }
        });
      }
    }
  }
  const entities = raw['entities'];
  if (!Array.isArray(entities)) {
    errors.push('surface.entities must be an array');
  } else {
    entities.forEach((entity, index) => {
      if (!isRecord(entity)) {
        errors.push(`surface.entities[${index}] must be an object`);
        return;
      }
      if (!isNonEmptyString(entity['id'])) errors.push(`surface.entities[${index}].id must be a non-empty string`);
      if (!isNonEmptyString(entity['title'])) errors.push(`surface.entities[${index}].title must be a non-empty string`);
      if (typeof entity['label'] !== 'string') errors.push(`surface.entities[${index}].label must be a string`);
      if (entity['sources'] !== undefined && !isStringArray(entity['sources'])) {
        errors.push(`surface.entities[${index}].sources must be an array of strings when present`);
      }
      if (!isRecord(entity['facts'])) errors.push(`surface.entities[${index}].facts must be an object`);
    });
  }
  const links = raw['links'];
  if (!Array.isArray(links)) {
    errors.push('surface.links must be an array');
  } else {
    links.forEach((link, index) => {
      if (!isRecord(link)) {
        errors.push(`surface.links[${index}] must be an object`);
        return;
      }
      if (!isNonEmptyString(link['from'])) errors.push(`surface.links[${index}].from must be a non-empty string`);
      if (!isNonEmptyString(link['relation'])) errors.push(`surface.links[${index}].relation must be a non-empty string`);
      if (!isNonEmptyString(link['to'])) errors.push(`surface.links[${index}].to must be a non-empty string`);
      if (typeof link['label'] !== 'string') errors.push(`surface.links[${index}].label must be a string`);
      if (link['sources'] !== undefined && !isStringArray(link['sources'])) {
        errors.push(`surface.links[${index}].sources must be an array of strings when present`);
      }
    });
  }
  const disagreements = raw['disagreements'];
  if (!Array.isArray(disagreements)) {
    errors.push('surface.disagreements must be an array');
  } else {
    disagreements.forEach((item, index) => {
      if (!isRecord(item) || !isNonEmptyString(item['text']) || !isStringArray(item['sources'])) {
        errors.push(`surface.disagreements[${index}] must have non-empty "text" and string[] "sources"`);
      }
    });
  }
  const unknowns = raw['unknowns'];
  if (!Array.isArray(unknowns)) {
    errors.push('surface.unknowns must be an array');
  } else {
    unknowns.forEach((item, index) => {
      if (!isRecord(item) || !isNonEmptyString(item['question']) || !isNonEmptyString(item['reason'])) {
        errors.push(`surface.unknowns[${index}] must have non-empty "question" and "reason"`);
      }
    });
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: raw as unknown as SurfaceRecord };
}

/** Whether a surface record has at least one `read` or `partial` source. */
export function hasReadSource(record: SurfaceRecord | null): boolean {
  return record !== null && record.sources.some((source) => source.status === 'read' || source.status === 'partial');
}

function unknownSurfaceReason(missing: readonly SurfaceName[]): string {
  return `Gap count is unknown because ${missing.join(' and ')} had no read or partial sources.`;
}

/** Compute the four site-contract gap metrics from the three surface records. */
export function computeGaps(
  polaris: SurfaceRecord,
  orrery: SurfaceRecord,
  trajectory: SurfaceRecord,
): readonly GapMetric[] {
  const polarisRead = hasReadSource(polaris);
  const orreryRead = hasReadSource(orrery);
  const trajectoryRead = hasReadSource(trajectory);

  const activeGoals = polaris.entities.filter(isActiveGoal);
  const activeGoalIds = new Set(activeGoals.map((goal) => goal.id));
  const nonActiveGoalsCount = polaris.entities.length - activeGoals.length;

  const productParts = orrery.entities.filter(isProductPart);
  const allPartIds = new Set(orrery.entities.map((part) => part.id));
  const nonProductPartsCount = orrery.entities.length - productParts.length;

  const openWork = trajectory.entities.filter(isOpenWork);
  const openWorkIds = new Set(openWork.map((work) => work.id));
  const deferredWorkCount = trajectory.entities.filter((work) => unwrapFact(work.facts['state']) === 'deferred').length;
  const closedWorkCount = trajectory.entities.filter((work) => unwrapFact(work.facts['state']) === 'closed').length;

  // Goals realized by at least one recorded part.
  const realizedGoals = new Set<string>();
  const partsRealizingActiveGoal = new Set<string>();
  for (const link of orrery.links) {
    if (link.relation !== 'realizes') continue;
    if (allPartIds.has(link.from) && activeGoalIds.has(link.to)) {
      realizedGoals.add(link.to);
      partsRealizingActiveGoal.add(link.from);
    }
  }

  // Goals served by at least one open work item, and open work items serving an active goal.
  const servedGoals = new Set<string>();
  const openWorkServingActiveGoal = new Set<string>();
  for (const link of trajectory.links) {
    if (link.relation !== 'serves') continue;
    if (openWorkIds.has(link.from) && activeGoalIds.has(link.to)) {
      servedGoals.add(link.to);
      openWorkServingActiveGoal.add(link.from);
    }
  }

  const goalsWithoutParts = activeGoals.filter((goal) => !realizedGoals.has(goal.id));
  const goalsWithoutOpenWork = activeGoals.filter((goal) => !servedGoals.has(goal.id));
  const partsWithoutGoals = productParts.filter((part) => !partsRealizingActiveGoal.has(part.id));
  const openWorkWithoutGoals = openWork.filter((work) => !openWorkServingActiveGoal.has(work.id));

  const share = (count: number, total: number): number => (total === 0 ? 0 : count / total);

  const workApartNote = closedWorkCount > 0
    ? `${deferredWorkCount} deferred listed apart; ${closedWorkCount} closed (historical)`
    : `${deferredWorkCount} deferred listed apart`;

  const makeMetric = (params: {
    readonly key: GapKey;
    readonly label: string;
    readonly universeRead: boolean;
    readonly contributors: readonly (readonly [SurfaceName, boolean])[];
    readonly items: readonly GapItem[];
    readonly total: number;
    readonly listedApartCount: number;
    readonly listedApartNote: string;
  }): GapMetric => {
    const missing = params.contributors.filter(([, read]) => !read).map(([name]) => name);
    if (missing.length > 0) {
      return {
        key: params.key,
        label: params.label,
        count: 'unknown',
        total: params.universeRead ? params.total : 'unknown',
        share: null,
        unknownReason: unknownSurfaceReason(missing),
        listedApartCount: params.listedApartCount,
        listedApartNote: params.listedApartNote,
        items: [],
      };
    }
    return {
      key: params.key,
      label: params.label,
      count: params.items.length,
      total: params.total,
      share: share(params.items.length, params.total),
      listedApartCount: params.listedApartCount,
      listedApartNote: params.listedApartNote,
      items: params.items,
    };
  };

  return [
    makeMetric({
      key: 'goals-without-parts',
      label: 'Active goals with no part realizing them',
      universeRead: polarisRead,
      contributors: [['polaris', polarisRead], ['orrery', orreryRead]],
      items: goalsWithoutParts.map((goal) => ({ id: goal.id, title: goal.title, surface: 'polaris' })),
      total: activeGoals.length,
      listedApartCount: nonActiveGoalsCount,
      listedApartNote: `${nonActiveGoalsCount} non-active goal(s) listed apart (purpose, limit, or retired)`,
    }),
    makeMetric({
      key: 'goals-without-open-work',
      label: 'Active goals with no open work serving them',
      universeRead: polarisRead,
      contributors: [['polaris', polarisRead], ['trajectory', trajectoryRead]],
      items: goalsWithoutOpenWork.map((goal) => ({ id: goal.id, title: goal.title, surface: 'polaris' })),
      total: activeGoals.length,
      listedApartCount: nonActiveGoalsCount,
      listedApartNote: `${nonActiveGoalsCount} non-active goal(s) listed apart (purpose, limit, or retired)`,
    }),
    makeMetric({
      key: 'parts-without-goals',
      label: 'Product parts realizing no goal',
      universeRead: orreryRead,
      contributors: [['orrery', orreryRead], ['polaris', polarisRead]],
      items: partsWithoutGoals.map((part) => ({ id: part.id, title: part.title, surface: 'orrery' })),
      total: productParts.length,
      listedApartCount: nonProductPartsCount,
      listedApartNote: `${nonProductPartsCount} non-product part(s) listed apart`,
    }),
    makeMetric({
      key: 'open-work-without-goals',
      label: 'Open work serving no goal',
      universeRead: trajectoryRead,
      contributors: [['trajectory', trajectoryRead], ['polaris', polarisRead]],
      items: openWorkWithoutGoals.map((work) => ({ id: work.id, title: work.title, surface: 'trajectory' })),
      total: openWork.length,
      listedApartCount: deferredWorkCount,
      listedApartNote: workApartNote,
    }),
  ];
}

/** Write UTF-8 text atomically via sibling temp file + fsync + rename so readers never observe a half-written file. */
export function writeFileAtomic(filePath: string, content: string): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tempPath = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
  try {
    const fd = fs.openSync(tempPath, 'w');
    try {
      fs.writeFileSync(fd, content, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    try {
      fs.rmSync(tempPath, { force: true });
    } catch {
      // Ignore secondary cleanup failures.
    }
    throw error;
  }
}

/** Serialize and write JSON atomically with trailing newline. */
export function writeJsonAtomic(filePath: string, value: unknown): void {
  writeFileAtomic(filePath, `${JSON.stringify(value, null, 2)}\n`);
}
