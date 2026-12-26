// `syzygy site trajectory export-v02`: exports a bounded profile-0.2 RDF atlas snapshot
// (`trajectory-v02.nt`) and trusted catalog entry (`catalog-entry.json`) conforming strictly
// to `apps/trajectory-study/graph.mjs`, `v02/input.mjs`, and `v02/project.mjs`.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { sha256 } from '@syzygy/support';
import { screenWorkItemTitle } from '@syzygy/three-surface-poc-core';
import { resolvePathIntent } from '../path-intent.js';
import {
  isActiveGoal,
  isWithinPath,
  unwrapFact,
  validateCaptureRecord,
  validateSurfaceRecord,
  writeFileAtomic,
  writeJsonAtomic,
  type SurfaceEntity,
} from './contract.js';
import { findEnclosingGitRepo } from './launch.js';
import { computeOpenDependencyMetrics } from './trajectory.js';

export interface ExportTrajectoryV02Options {
  readonly captureIri?: string;
  readonly identity?: string;
}

interface V02CatalogEntry {
  readonly file: 'trajectory-v02.nt';
  readonly identity: string;
  readonly capture: string;
  readonly issuers: readonly string[];
  readonly digest: string;
}

export type ExportTrajectoryV02Result =
  | {
      readonly ok: true;
      readonly outDir: string;
      readonly toDir: string;
      readonly ntPath: string;
      readonly catalogPath: string;
      readonly catalogEntry: V02CatalogEntry;
      readonly workItems: number;
      readonly outcomes: number;
      readonly relations: number;
      readonly triples: number;
      readonly truncatedItems: number;
      readonly coverage: 'Complete' | 'Partial' | 'Unknown';
    }
  | {
      readonly ok: false;
      readonly exitCode: 1 | 2;
      readonly error: string;
    };

const W = 'https://ontological.tze.how/namespaces/syzygy/work#';
const OP = 'https://ontological.tze.how/namespaces/core/provenance#';
const PROV = 'http://www.w3.org/ns/prov#';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const RDFS_LABEL = 'http://www.w3.org/2000/01/rdf-schema#label';
const XSD = 'http://www.w3.org/2001/XMLSchema#';
const ENTITY_PREFIX = 'https://ontological.tze.how/entities/syzygy/';
const WORK_ITEM_RULE = `${W}WorkItemByIssuer`;
const WORK_ITEM_PREFIX = `${ENTITY_PREFIX}WorkItem/`;
const OUTCOME_RULE = `${W}OutcomeByIssuer`;
const OUTCOME_PREFIX = `${ENTITY_PREFIX}Outcome/`;
const PRODUCER_BASE = 'https://syzygy.local/trajectory/v02';

const ALLOWED_IRI_RE = /^https?:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9._~:/#-]*$/u;
const UTC_INSTANT_RE = /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+]00:00)$/u;

const MAX_WORK_ITEMS = 100;
const MAX_TRIPLES = 900;
const MAX_NT_CHARS = 500_000;
const MAX_CAPTURE_IRI_LENGTH = 420;
const MAX_TERM_LENGTH = 500;
const MAX_JSON_FILE_BYTES = 32 * 1024 * 1024;
const HEADER_TRIPLES = 9;
const OUTCOME_TRIPLES = 8;
const WORK_ITEM_TRIPLES = 11;
const RELATION_TRIPLES = 6;

const RESOLVED_LINK_PREDICATES = new Set<string>([
  `${W}run`,
  `${W}parentCall`,
  `${W}subject`,
  `${W}context`,
  `${W}from`,
  `${W}to`,
  `${W}item`,
  `${W}project`,
  `${W}owner`,
  `${W}assignee`,
  `${W}reviewer`,
  `${PROV}wasGeneratedBy`,
]);

type RawRow = readonly [string, string, 'iri' | 'literal', string];

interface EmittedWorkSpec {
  readonly entity: SurfaceEntity;
  readonly handle: string;
  readonly issuer: string;
  readonly nativeKind: string;
  readonly nativeId: string;
  readonly displayKey: string;
  readonly labelText: string;
  readonly statusIri: string;
}

interface EmittedOutcomeSpec {
  readonly entity: SurfaceEntity;
  readonly handle: string;
  readonly issuer: string;
  readonly nativeId: string;
  readonly labelText: string;
}

interface EmittedRelationSpec {
  readonly fromHandle: string;
  readonly kindName: 'Requires' | 'RequiredFor' | 'Candidate';
  readonly toHandle: string;
}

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

/** Build a clean ASCII IRI path segment strictly matching `[A-Za-z0-9._-]+` (never emits `%`). */
function cleanIriSlug(raw: string, fallback: string, maxLen = 40): string {
  const ascii = toWellFormedString(raw)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/gu, '-')
    .replace(/-+/gu, '-')
    .replace(/^[-.]+|[-.]+$/gu, '');
  const trimmed = ascii.slice(0, maxLen).replace(/[-.]+$/gu, '');
  return trimmed.length > 0 ? trimmed : fallback;
}

/** Ensure an IRI strictly satisfies `graph.mjs` IRI regex, length <= 500, and passes `screenWorkItemTitle`. */
function ensureCleanIri(candidate: string, safeFallback: string): string {
  if (candidate.length <= MAX_TERM_LENGTH && ALLOWED_IRI_RE.test(candidate) && 'text' in screenWorkItemTitle(candidate)) {
    return candidate;
  }
  return safeFallback;
}

/** Slice a well-formed UTF-16 string to at most `maxCodeUnits` without splitting a surrogate pair. */
function safeSliceUtf16(input: string, maxCodeUnits: number): string {
  const wf = toWellFormedString(input);
  if (wf.length <= maxCodeUnits) return wf;
  let end = maxCodeUnits;
  const last = wf.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) {
    end -= 1;
  }
  return wf.slice(0, end);
}

/** Sanitize and screen an arbitrary literal for the narrow single-line N-Triples subset. */
function sanitizeV02Literal(raw: string, fallback: string, maxLen = 360): string {
  const collapsed = toWellFormedString(raw)
    .replace(/[\u0000-\u001f\u007f-\u009f]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  const singleLine = safeSliceUtf16(collapsed, maxLen).trim();
  const candidate = singleLine.length > 0 ? singleLine : fallback;
  const screened = screenWorkItemTitle(candidate);
  if ('text' in screened) return screened.text;
  const redacted = `${fallback} [withheld: ${screened.withheld}]`;
  const redactedCheck = screenWorkItemTitle(redacted);
  return 'text' in redactedCheck ? redactedCheck.text : fallback;
}

function escapeNtLiteral(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}

function formatNtTriple(row: RawRow, datatype?: string): string {
  const [s, p, k, o] = row;
  if (k === 'iri') {
    return `<${s}> <${p}> <${o}> .`;
  }
  const escaped = `"${escapeNtLiteral(o)}"`;
  return datatype !== undefined ? `<${s}> <${p}> ${escaped}^^<${datatype}> .` : `<${s}> <${p}> ${escaped} .`;
}

function normalizeUtcInstant(raw: string): string {
  const trimmed = raw.trim();
  if (UTC_INSTANT_RE.test(trimmed)) {
    const ms = Date.parse(trimmed);
    if (Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === trimmed.slice(0, 10)) {
      return trimmed;
    }
  }
  const ms = Date.parse(trimmed);
  if (Number.isFinite(ms)) {
    return new Date(ms).toISOString();
  }
  return '1970-01-01T00:00:00Z';
}

function readJsonFile(filePath: string): { readonly ok: true; readonly data: unknown } | { readonly ok: false; readonly error: string } {
  let stats: fs.Stats;
  try {
    stats = fs.statSync(filePath);
  } catch (cause) {
    return { ok: false, error: `cannot inspect ${filePath} (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})` };
  }
  if (!stats.isFile()) {
    return { ok: false, error: `${filePath} is not a regular file` };
  }
  if (stats.size > MAX_JSON_FILE_BYTES) {
    return { ok: false, error: `${filePath} exceeds the ${MAX_JSON_FILE_BYTES} byte read limit` };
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

function parseWorkIdentity(workId: string): {
  readonly trackerSlug: string;
  readonly nativeKind: string;
  readonly nativeId: string;
  readonly displayKey: string;
} {
  if (workId.startsWith('work:bd/')) {
    const raw = workId.slice('work:bd/'.length);
    let decoded = raw;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      decoded = raw;
    }
    return { trackerSlug: 'beads', nativeKind: 'bead', nativeId: decoded, displayKey: decoded };
  }
  if (workId.startsWith('work:gh/pr-')) {
    const num = workId.slice('work:gh/pr-'.length);
    return { trackerSlug: 'github', nativeKind: 'pull-request', nativeId: `pr-${num}`, displayKey: `PR #${num}` };
  }
  if (workId.startsWith('work:gh/')) {
    const num = workId.slice('work:gh/'.length);
    return { trackerSlug: 'github', nativeKind: 'issue', nativeId: num, displayKey: `#${num}` };
  }
  if (workId.startsWith('work:git/')) {
    const sha = workId.slice('work:git/'.length);
    return { trackerSlug: 'git', nativeKind: 'commit', nativeId: sha, displayKey: sha };
  }
  const rest = workId.startsWith('work:') ? workId.slice('work:'.length) : workId;
  const slash = rest.indexOf('/');
  if (slash > 0) {
    const tracker = cleanIriSlug(rest.slice(0, slash), 'tracker', 24);
    const idPart = rest.slice(slash + 1) || rest;
    return { trackerSlug: tracker, nativeKind: 'item', nativeId: idPart, displayKey: idPart };
  }
  return { trackerSlug: 'work', nativeKind: 'item', nativeId: rest || 'item', displayKey: rest || 'item' };
}

function workStatePriority(state: string): number {
  switch (state) {
    case 'blocked': return 1;
    case 'active': return 2;
    case 'review': return 3;
    case 'ready': return 4;
    case 'planned': return 5;
    case 'proposed': return 6;
    case 'unknown': return 7;
    case 'deferred': return 20;
    case 'closed': return 30;
    default: return 10;
  }
}

/** Exact RFC 8785 key binding matching `apps/trajectory-study/v02/input.mjs` (`bind`). */
function bindCanonicalEntity(cls: 'WorkItem' | 'Outcome', issuer: string, nativeId: string, nativeKind?: string): string {
  if (cls === 'WorkItem') {
    const key = [
      { iri: issuer },
      { literal: { datatype: `${XSD}string`, value: nativeKind ?? 'item' } },
      { literal: { datatype: `${XSD}string`, value: nativeId } },
    ];
    // Member order MUST be `{ key, rule }` to match RFC 8785 / v02/input.mjs.
    return `${WORK_ITEM_PREFIX}${sha256(JSON.stringify({ key, rule: WORK_ITEM_RULE }))}`;
  }
  const key = [
    { iri: issuer },
    { literal: { datatype: `${XSD}string`, value: nativeId } },
  ];
  return `${OUTCOME_PREFIX}${sha256(JSON.stringify({ key, rule: OUTCOME_RULE }))}`;
}

/** Compute exact canonical resolved-row SHA-256 digest matching `v02/input.mjs` + `v02/project.mjs`. */
function computeV02Digest(
  captureIri: string,
  rows: readonly RawRow[],
  workSpecs: readonly EmittedWorkSpec[],
  outcomeSpecs: readonly EmittedOutcomeSpec[],
): string {
  const names = new Map<string, string>();
  for (const w of workSpecs) {
    names.set(w.handle, bindCanonicalEntity('WorkItem', w.issuer, w.nativeId, w.nativeKind));
  }
  for (const o of outcomeSpecs) {
    names.set(o.handle, bindCanonicalEntity('Outcome', o.issuer, o.nativeId));
  }

  const subjects = new Set<string>(rows.map((r) => r[0]));
  for (const s of subjects) {
    if (s === captureIri || names.has(s)) continue;
    names.set(s, `${ENTITY_PREFIX}local/${sha256(JSON.stringify([captureIri, s]))}`);
  }

  const resolvedStrings = new Set<string>();
  for (const [s, p, k, o] of rows) {
    const rs = names.get(s) ?? s;
    const ro = k === 'iri' && RESOLVED_LINK_PREDICATES.has(p) ? (names.get(o) ?? o) : o;
    resolvedStrings.add(JSON.stringify([rs, p, k, ro]));
  }
  const sortedOrdered = [...resolvedStrings].sort().map((str) => JSON.parse(str) as unknown);
  return sha256(JSON.stringify(sortedOrdered));
}

function buildGraphRowsAndNt(params: {
  readonly captureIri: string;
  readonly scopeIri: string;
  readonly activityIri: string;
  readonly identity: string;
  readonly revision: string;
  readonly observedAt: string;
  readonly coverage: 'Complete' | 'Partial' | 'Unknown';
  readonly workSpecs: readonly EmittedWorkSpec[];
  readonly outcomeSpecs: readonly EmittedOutcomeSpec[];
  readonly relations: readonly EmittedRelationSpec[];
}): { readonly rows: readonly RawRow[]; readonly ntText: string } {
  const rows: RawRow[] = [];
  const lines: string[] = [];

  const emit = (s: string, p: string, k: 'iri' | 'literal', o: string, datatype?: string): void => {
    const row: RawRow = [s, p, k, o];
    rows.push(row);
    lines.push(formatNtTriple(row, datatype));
  };

  // Header: Activity (3 triples) + Snapshot (6 triples) = 9 triples.
  emit(params.activityIri, RDF_TYPE, 'iri', `${PROV}Activity`);
  emit(params.activityIri, `${OP}sourceIdentity`, 'literal', params.identity);
  emit(params.activityIri, `${OP}sourceRevision`, 'literal', params.revision);

  emit(params.captureIri, RDF_TYPE, 'iri', `${W}Snapshot`);
  emit(params.captureIri, `${W}profile`, 'literal', '0.2');
  emit(params.captureIri, `${PROV}wasGeneratedBy`, 'iri', params.activityIri);
  emit(params.captureIri, `${W}scope`, 'iri', params.scopeIri);
  emit(params.captureIri, `${W}coverage`, 'iri', `${W}${params.coverage}`);
  emit(params.captureIri, `${W}observedAt`, 'literal', params.observedAt, `${XSD}dateTime`);

  const recordBase = params.captureIri.endsWith('/') ? params.captureIri.slice(0, -1) : params.captureIri;
  const fallbackBase = `${PRODUCER_BASE}/s/${sha256(params.captureIri).slice(0, 12)}`;
  let recordSeq = 0;

  // Outcomes (8 triples each)
  for (const outcome of params.outcomeSpecs) {
    emit(outcome.handle, RDF_TYPE, 'iri', `${W}Outcome`);
    emit(outcome.handle, `${W}issuer`, 'iri', outcome.issuer);
    emit(outcome.handle, `${W}nativeId`, 'literal', outcome.nativeId);

    const obsSeq = ++recordSeq;
    const obs = ensureCleanIri(`${recordBase}/obs/${obsSeq}`, `${fallbackBase}/obs/${obsSeq}`);
    emit(obs, RDF_TYPE, 'iri', `${W}Observation`);
    emit(obs, `${W}snapshot`, 'iri', params.captureIri);
    emit(obs, `${W}context`, 'iri', params.scopeIri);
    emit(obs, `${W}subject`, 'iri', outcome.handle);
    emit(obs, RDFS_LABEL, 'literal', outcome.labelText);
  }

  // WorkItems (11 triples each)
  for (const work of params.workSpecs) {
    emit(work.handle, RDF_TYPE, 'iri', `${W}WorkItem`);
    emit(work.handle, `${W}issuer`, 'iri', work.issuer);
    emit(work.handle, `${W}nativeId`, 'literal', work.nativeId);
    emit(work.handle, `${W}nativeKind`, 'literal', work.nativeKind);

    const obsSeq = ++recordSeq;
    const obs = ensureCleanIri(`${recordBase}/obs/${obsSeq}`, `${fallbackBase}/obs/${obsSeq}`);
    emit(obs, RDF_TYPE, 'iri', `${W}Observation`);
    emit(obs, `${W}snapshot`, 'iri', params.captureIri);
    emit(obs, `${W}context`, 'iri', params.scopeIri);
    emit(obs, `${W}subject`, 'iri', work.handle);
    emit(obs, RDFS_LABEL, 'literal', work.labelText);
    emit(obs, `${W}displayKey`, 'literal', work.displayKey);
    emit(obs, `${W}status`, 'iri', work.statusIri);
  }

  // Relations (6 triples each)
  let relSeq = 0;
  for (const rel of params.relations) {
    const seq = ++relSeq;
    const r = ensureCleanIri(`${recordBase}/rel/${seq}`, `${fallbackBase}/rel/${seq}`);
    emit(r, RDF_TYPE, 'iri', `${W}Relation`);
    emit(r, `${W}snapshot`, 'iri', params.captureIri);
    emit(r, `${W}context`, 'iri', params.scopeIri);
    emit(r, `${W}from`, 'iri', rel.fromHandle);
    emit(r, `${W}kind`, 'iri', `${W}${rel.kindName}`);
    emit(r, `${W}to`, 'iri', rel.toHandle);
  }

  return { rows, ntText: `${lines.join('\n')}\n` };
}

function validateExportTargetDir(
  toDir: string,
  projectReal: string,
): { readonly ok: true; readonly toReal: string } | { readonly ok: false; readonly exitCode: 2; readonly error: string } {
  const toIntent = resolvePathIntent(path.resolve(toDir));
  if (!toIntent.resolved) {
    return { ok: false, exitCode: 2, error: `export target directory cannot be resolved (${toIntent.reason}): ${toIntent.detail}` };
  }
  const toReal = toIntent.realPath;
  if (isWithinPath(projectReal, toReal)) {
    return { ok: false, exitCode: 2, error: `export target ${toReal} lies inside project ${projectReal}; choose a directory outside the project` };
  }
  if (isWithinPath(toReal, projectReal)) {
    return { ok: false, exitCode: 2, error: `export target ${toReal} contains project ${projectReal}; choose a directory outside the project hierarchy` };
  }
  const enclosing = findEnclosingGitRepo(toReal);
  if (typeof enclosing === 'object') {
    return { ok: false, exitCode: 2, error: `export target cannot be inspected: ${enclosing.unreadable}` };
  }
  if (enclosing !== undefined) {
    return { ok: false, exitCode: 2, error: `export target ${toReal} lies inside Git repository ${enclosing}; choose a directory outside every repository` };
  }
  try {
    const stats = fs.lstatSync(toReal);
    if (!stats.isDirectory()) {
      return { ok: false, exitCode: 2, error: `export target ${toReal} exists and is not a directory` };
    }
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code ?? 'unknown-error';
    if (code !== 'ENOENT') {
      return { ok: false, exitCode: 2, error: `export target ${toReal} cannot be inspected (${code})` };
    }
  }
  for (const filename of ['trajectory-v02.nt', 'catalog-entry.json']) {
    const targetPath = path.join(toReal, filename);
    try {
      const stats = fs.lstatSync(targetPath);
      if (stats.isSymbolicLink() || stats.isDirectory() || !stats.isFile()) {
        return { ok: false, exitCode: 2, error: `export target file ${targetPath} is a symlink or non-regular file` };
      }
    } catch (cause) {
      const code = (cause as NodeJS.ErrnoException).code ?? 'unknown-error';
      if (code !== 'ENOENT' && code !== 'ENOTDIR') {
        return { ok: false, exitCode: 2, error: `export target file ${targetPath} cannot be inspected (${code})` };
      }
    }
  }
  return { ok: true, toReal };
}

/**
 * Export `<out>/data/trajectory.json` (plus optional active goals from `<out>/data/polaris.json`)
 * into `<toDir>/trajectory-v02.nt` and `<toDir>/catalog-entry.json`.
 */
export function exportTrajectoryV02(
  outDir: string,
  toDir: string,
  options: ExportTrajectoryV02Options = {},
): ExportTrajectoryV02Result {
  const outIntent = resolvePathIntent(path.resolve(outDir));
  if (!outIntent.resolved) {
    return { ok: false, exitCode: 2, error: `output directory cannot be resolved (${outIntent.reason}): ${outIntent.detail}` };
  }
  const outReal = outIntent.realPath;

  const captureRaw = readJsonFile(path.join(outReal, 'data', 'capture.json'));
  if (!captureRaw.ok) return { ok: false, exitCode: 2, error: captureRaw.error };
  const captureValidated = validateCaptureRecord(captureRaw.data);
  if (!captureValidated.ok) {
    return { ok: false, exitCode: 2, error: `capture.json invalid: ${captureValidated.errors.join('; ')}` };
  }
  const capture = captureValidated.value;

  const projectIntent = resolvePathIntent(path.resolve(capture.project.path));
  if (!projectIntent.resolved) {
    return {
      ok: false,
      exitCode: 2,
      error: `capture.project.path cannot be resolved (${projectIntent.reason}): ${projectIntent.detail}`,
    };
  }
  const targetCheck = validateExportTargetDir(toDir, projectIntent.realPath);
  if (!targetCheck.ok) return targetCheck;
  const toReal = targetCheck.toReal;

  const trajRaw = readJsonFile(path.join(outReal, 'data', 'trajectory.json'));
  if (!trajRaw.ok) return { ok: false, exitCode: 2, error: trajRaw.error };
  const trajValidated = validateSurfaceRecord(trajRaw.data, 'trajectory');
  if (!trajValidated.ok) {
    return { ok: false, exitCode: 2, error: `trajectory.json invalid: ${trajValidated.errors.join('; ')}` };
  }
  const trajectory = trajValidated.value;
  if (trajectory.revision !== capture.revision) {
    return {
      ok: false,
      exitCode: 2,
      error: `trajectory.json revision ${JSON.stringify(trajectory.revision)} does not match capture.revision ${JSON.stringify(capture.revision)}`,
    };
  }

  // Optional active goals from polaris.json when present, valid, same revision, and read.
  let activeGoals: SurfaceEntity[] = [];
  const goalsRaw = readJsonFile(path.join(outReal, 'data', 'polaris.json'));
  if (goalsRaw.ok) {
    const goalsValidated = validateSurfaceRecord(goalsRaw.data, 'polaris');
    if (
      goalsValidated.ok &&
      goalsValidated.value.revision === capture.revision &&
      goalsValidated.value.sources.some((s) => s.status === 'read' || s.status === 'partial')
    ) {
      activeGoals = goalsValidated.value.entities.filter(isActiveGoal);
    }
  }

  const projectSlug = cleanIriSlug(capture.project.name, 'project', 32);
  const revSlug = capture.revision !== null
    ? cleanIriSlug(capture.revision.slice(0, 12), 'rev', 16)
    : `folder-${sha256(capture.capturedAt).slice(0, 12)}`;

  const defaultCaptureIri = `${PRODUCER_BASE}/${projectSlug}/snapshots/${revSlug}`;
  const captureIri = options.captureIri !== undefined ? options.captureIri : defaultCaptureIri;
  if (
    captureIri.length > MAX_CAPTURE_IRI_LENGTH ||
    !ALLOWED_IRI_RE.test(captureIri) ||
    captureIri.startsWith(ENTITY_PREFIX) ||
    !('text' in screenWorkItemTitle(captureIri))
  ) {
    return {
      ok: false,
      exitCode: 2,
      error: `captureIri ${JSON.stringify(captureIri)} is invalid, exceeds ${MAX_CAPTURE_IRI_LENGTH} characters, or uses reserved entity namespace`,
    };
  }

  const handleBase = captureIri.endsWith('/') ? captureIri.slice(0, -1) : captureIri;
  const captureHash = sha256(captureIri).slice(0, 12);
  const scopeIri = ensureCleanIri(`${handleBase}/scope`, `${PRODUCER_BASE}/s/${captureHash}/scope`);
  const activityIri = ensureCleanIri(`${handleBase}/activity`, `${PRODUCER_BASE}/s/${captureHash}/activity`);

  const identity = sanitizeV02Literal(options.identity ?? capture.project.name, 'syzygy-project', 120);
  const revision = sanitizeV02Literal(capture.revision ?? `folder-${capture.capturedAt}`, 'unknown-revision', 120);
  const observedAt = normalizeUtcInstant(capture.capturedAt);

  // Build prioritized work items (bottlenecks & blocked/active open items first).
  const metrics = computeOpenDependencyMetrics(trajectory.entities, trajectory.links);
  const prioritizedEntities = [...trajectory.entities].sort((a, b) => {
    const sa = typeof unwrapFact(a.facts['state']) === 'string' ? String(unwrapFact(a.facts['state'])) : 'unknown';
    const sb = typeof unwrapFact(b.facts['state']) === 'string' ? String(unwrapFact(b.facts['state'])) : 'unknown';
    const openA = sa !== 'closed' && sa !== 'deferred' ? 0 : 1;
    const openB = sb !== 'closed' && sb !== 'deferred' ? 0 : 1;
    if (openA !== openB) return openA - openB;
    const clearsDiff = (metrics.clearsCount.get(b.id) ?? 0) - (metrics.clearsCount.get(a.id) ?? 0);
    if (clearsDiff !== 0) return clearsDiff;
    const stateDiff = workStatePriority(sa) - workStatePriority(sb);
    if (stateDiff !== 0) return stateDiff;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  // Build canonical specs for all work items (deduplicating issuer/nativeKind/nativeId keys safely).
  const usedWorkKeys = new Set<string>();
  const allWorkSpecs: EmittedWorkSpec[] = [];
  const workSpecById = new Map<string, EmittedWorkSpec>();
  prioritizedEntities.forEach((entity, idx) => {
    const parsed = parseWorkIdentity(entity.id);
    const issuer = ensureCleanIri(
      `${PRODUCER_BASE}/${projectSlug}/issuers/${parsed.trackerSlug}`,
      `${PRODUCER_BASE}/issuers/${parsed.trackerSlug}`,
    );
    const nativeKind = sanitizeV02Literal(parsed.nativeKind, 'item', 48);
    let nativeId = sanitizeV02Literal(parsed.nativeId, `item-${idx + 1}`, 120);
    const keyStr = JSON.stringify([issuer, nativeKind, nativeId]);
    if (usedWorkKeys.has(keyStr)) {
      nativeId = `${nativeId}-${sha256(entity.id).slice(0, 8)}`;
    }
    usedWorkKeys.add(JSON.stringify([issuer, nativeKind, nativeId]));

    const stateRaw = typeof unwrapFact(entity.facts['state']) === 'string' ? String(unwrapFact(entity.facts['state'])) : 'unknown';
    const statusSlug = cleanIriSlug(stateRaw, 'unknown', 24);
    const statusIri = ensureCleanIri(
      `${PRODUCER_BASE}/${projectSlug}/status/${statusSlug}`,
      `${PRODUCER_BASE}/status/${statusSlug}`,
    );
    const handle = `${handleBase}/work/w-${idx + 1}-${sha256(entity.id).slice(0, 8)}`;
    const spec: EmittedWorkSpec = {
      entity,
      handle: ensureCleanIri(handle, `${PRODUCER_BASE}/s/${captureHash}/w/${idx + 1}`),
      issuer,
      nativeKind,
      nativeId,
      displayKey: sanitizeV02Literal(parsed.displayKey, nativeId, 80),
      labelText: sanitizeV02Literal(entity.title, nativeId, 320),
      statusIri,
    };
    allWorkSpecs.push(spec);
    workSpecById.set(entity.id, spec);
  });

  // Prioritize active goals served by higher-priority work items first.
  const servedByCount = new Map<string, number>();
  for (const link of trajectory.links) {
    if (link.relation === 'serves') {
      servedByCount.set(link.to, (servedByCount.get(link.to) ?? 0) + 1);
    }
  }
  const prioritizedGoals = [...activeGoals].sort((a, b) => {
    const diff = (servedByCount.get(b.id) ?? 0) - (servedByCount.get(a.id) ?? 0);
    if (diff !== 0) return diff;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const goalsIssuer = ensureCleanIri(
    `${PRODUCER_BASE}/${projectSlug}/issuers/goals`,
    `${PRODUCER_BASE}/issuers/goals`,
  );
  const usedOutcomeKeys = new Set<string>();
  const allOutcomeSpecs: EmittedOutcomeSpec[] = [];
  const outcomeSpecById = new Map<string, EmittedOutcomeSpec>();
  prioritizedGoals.forEach((goal, idx) => {
    const rawSlug = goal.id.startsWith('goal:') ? goal.id.slice('goal:'.length) : goal.id;
    let nativeId = sanitizeV02Literal(rawSlug, `goal-${idx + 1}`, 120);
    if (usedOutcomeKeys.has(nativeId)) {
      nativeId = `${nativeId}-${sha256(goal.id).slice(0, 8)}`;
    }
    usedOutcomeKeys.add(nativeId);
    const handle = ensureCleanIri(
      `${handleBase}/outcome/o-${idx + 1}-${sha256(goal.id).slice(0, 8)}`,
      `${PRODUCER_BASE}/s/${captureHash}/o/${idx + 1}`,
    );
    const spec: EmittedOutcomeSpec = {
      entity: goal,
      handle,
      issuer: goalsIssuer,
      nativeId,
      labelText: sanitizeV02Literal(goal.title, nativeId, 320),
    };
    allOutcomeSpecs.push(spec);
    outcomeSpecById.set(goal.id, spec);
  });

  // Collect candidate relations (deduplicated, ordered: Requires -> RequiredFor -> Candidate).
  const buildRelationsForSelection = (
    selectedWork: readonly EmittedWorkSpec[],
    selectedOutcomes: readonly EmittedOutcomeSpec[],
  ): EmittedRelationSpec[] => {
    const wSet = new Set(selectedWork.map((w) => w.entity.id));
    const oSet = new Set(selectedOutcomes.map((o) => o.entity.id));
    const seen = new Set<string>();
    const reqs: EmittedRelationSpec[] = [];
    const requiredFor: EmittedRelationSpec[] = [];
    const candidates: EmittedRelationSpec[] = [];

    for (const link of trajectory.links) {
      if (link.relation === 'requires') {
        if (link.from === link.to || !wSet.has(link.from) || !wSet.has(link.to)) continue;
        const fromHandle = workSpecById.get(link.from)!.handle;
        const toHandle = workSpecById.get(link.to)!.handle;
        const key = `${fromHandle}\0Requires\0${toHandle}`;
        if (seen.has(key)) continue;
        seen.add(key);
        reqs.push({ fromHandle, kindName: 'Requires', toHandle });
      } else if (link.relation === 'serves') {
        if (!wSet.has(link.from) || !oSet.has(link.to)) continue;
        if (link.label !== 'observed' && link.label !== 'inferred') continue;
        const kindName = link.label === 'observed' ? 'RequiredFor' : 'Candidate';
        const fromHandle = workSpecById.get(link.from)!.handle;
        const toHandle = outcomeSpecById.get(link.to)!.handle;
        const key = `${fromHandle}\0${kindName}\0${toHandle}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (kindName === 'RequiredFor') requiredFor.push({ fromHandle, kindName, toHandle });
        else candidates.push({ fromHandle, kindName, toHandle });
      }
    }
    return [...reqs, ...requiredFor, ...candidates];
  };

  // Step 1: Check whether the complete graph already fits within <=100 WorkItems, <=900 triples, <=500000 chars.
  let selectedWork: EmittedWorkSpec[] = allWorkSpecs;
  let selectedOutcomes: EmittedOutcomeSpec[] = allOutcomeSpecs;
  let selectedRelations: EmittedRelationSpec[] = buildRelationsForSelection(selectedWork, selectedOutcomes);
  let truncated = false;

  const fullTripleCount =
    HEADER_TRIPLES +
    selectedOutcomes.length * OUTCOME_TRIPLES +
    selectedWork.length * WORK_ITEM_TRIPLES +
    selectedRelations.length * RELATION_TRIPLES;

  if (selectedWork.length > MAX_WORK_ITEMS || fullTripleCount > MAX_TRIPLES) {
    truncated = true;
    // Cap outcomes so work items and dependency edges keep primary space.
    selectedOutcomes = allOutcomeSpecs.slice(0, Math.min(allOutcomeSpecs.length, 15));
    const outcomeTriples = selectedOutcomes.length * OUTCOME_TRIPLES;

    // Reserve space for up to 30 high-priority relations (or fewer if total available relations is smaller).
    const maxWorkBudget = Math.max(
      1,
      Math.min(MAX_WORK_ITEMS, Math.floor((MAX_TRIPLES - HEADER_TRIPLES - outcomeTriples) / WORK_ITEM_TRIPLES)),
    );
    // Reserve room for relations among top work items while keeping as many prioritized work items as fit.
    const candidateWorkCount = Math.min(allWorkSpecs.length, maxWorkBudget);
    selectedWork = allWorkSpecs.slice(0, candidateWorkCount);
    let candidateRelations = buildRelationsForSelection(selectedWork, selectedOutcomes);

    // If work + outcomes + relations exceed 900 triples, balance by trimming excess work items if needed to preserve core requires edges, then capping relations cleanly at <=900 triples.
    const requiresCountAtTop = candidateRelations.filter((r) => r.kindName === 'Requires').length;
    const reserveRelations = Math.min(candidateRelations.length, Math.max(requiresCountAtTop, 20), 40);
    const targetWorkCap = Math.min(
      allWorkSpecs.length,
      MAX_WORK_ITEMS,
      Math.max(1, Math.floor((MAX_TRIPLES - HEADER_TRIPLES - outcomeTriples - reserveRelations * RELATION_TRIPLES) / WORK_ITEM_TRIPLES)),
    );
    if (selectedWork.length > targetWorkCap && candidateRelations.length > 0) {
      selectedWork = allWorkSpecs.slice(0, targetWorkCap);
      candidateRelations = buildRelationsForSelection(selectedWork, selectedOutcomes);
    }

    const remainingTriples = Math.max(
      0,
      MAX_TRIPLES - HEADER_TRIPLES - selectedOutcomes.length * OUTCOME_TRIPLES - selectedWork.length * WORK_ITEM_TRIPLES,
    );
    const maxRelations = Math.floor(remainingTriples / RELATION_TRIPLES);
    selectedRelations = candidateRelations.slice(0, maxRelations);
  }

  // Determine honest v02 coverage.
  const anyReadOrPartial = trajectory.sources.some((s) => s.status === 'read' || s.status === 'partial');
  const hasLeftOut = (trajectory.coverage.leftOut?.length ?? 0) > 0;
  const anyPartial = trajectory.sources.some((s) => s.status === 'partial');
  const incompleteTotal =
    trajectory.coverage.total === null || trajectory.coverage.shown < trajectory.coverage.total;
  let coverage: 'Complete' | 'Partial' | 'Unknown';
  if (!anyReadOrPartial) {
    coverage = 'Unknown';
  } else if (truncated || hasLeftOut || anyPartial || incompleteTotal) {
    coverage = 'Partial';
  } else {
    coverage = 'Complete';
  }

  // Final byte-size enforcement (<= 500,000 chars).
  let built = buildGraphRowsAndNt({
    captureIri,
    scopeIri,
    activityIri,
    identity,
    revision,
    observedAt,
    coverage,
    workSpecs: selectedWork,
    outcomeSpecs: selectedOutcomes,
    relations: selectedRelations,
  });

  while (
    built.ntText.length > MAX_NT_CHARS &&
    (selectedRelations.length > 0 || selectedWork.length > 0 || selectedOutcomes.length > 0)
  ) {
    truncated = true;
    coverage = anyReadOrPartial ? 'Partial' : 'Unknown';
    if (selectedRelations.length > 0) {
      selectedRelations = selectedRelations.slice(0, Math.floor(selectedRelations.length / 2));
    } else if (selectedWork.length > 0) {
      selectedWork = selectedWork.slice(0, Math.floor(selectedWork.length / 2));
    } else {
      selectedOutcomes = selectedOutcomes.slice(0, Math.floor(selectedOutcomes.length / 2));
    }
    built = buildGraphRowsAndNt({
      captureIri,
      scopeIri,
      activityIri,
      identity,
      revision,
      observedAt,
      coverage,
      workSpecs: selectedWork,
      outcomeSpecs: selectedOutcomes,
      relations: selectedRelations,
    });
  }

  const issuerSet = new Set<string>();
  for (const w of selectedWork) issuerSet.add(w.issuer);
  for (const o of selectedOutcomes) issuerSet.add(o.issuer);
  const issuers = [...issuerSet].sort();

  const digest = computeV02Digest(captureIri, built.rows, selectedWork, selectedOutcomes);
  const catalogEntry: V02CatalogEntry = {
    file: 'trajectory-v02.nt',
    identity,
    capture: captureIri,
    issuers,
    digest,
  };

  const ntPath = path.join(toReal, 'trajectory-v02.nt');
  const catalogPath = path.join(toReal, 'catalog-entry.json');
  writeFileAtomic(ntPath, built.ntText);
  writeJsonAtomic(catalogPath, catalogEntry);

  return {
    ok: true,
    outDir: outReal,
    toDir: toReal,
    ntPath,
    catalogPath,
    catalogEntry,
    workItems: selectedWork.length,
    outcomes: selectedOutcomes.length,
    relations: selectedRelations.length,
    triples: built.rows.length,
    truncatedItems: trajectory.entities.length - selectedWork.length,
    coverage,
  };
}
