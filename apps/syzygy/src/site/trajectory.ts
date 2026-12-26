// `syzygy site trajectory record` & `syzygy site trajectory link`:
// Deterministic Trajectory tracker importers (Beads, GitHub Issues/PRs, Git history fallback)
// and cross-surface linker (`serves` -> active Polaris goals, `touches` -> Orrery parts).
// Enforces async child processes only, zero working-tree code reads in Git mode,
// recorded-only `requires` edges, and zero inferred links on closed work items.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { isRecord } from '@syzygy/support';
import { PWB_SECRET_POLICY, compileDetectors, detectSecrets } from '@syzygy/three-surface-poc-core';
import { resolvePathIntent } from '../path-intent.js';
import {
  SITE_CONTRACT_VERSION,
  isActiveGoal,
  unwrapFact,
  validateCaptureRecord,
  validateSurfaceRecord,
  writeJsonAtomic,
  type CaptureRecord,
  type EpistemicLabel,
  type SurfaceEntity,
  type SurfaceLink,
  type SurfaceRecord,
  type SurfaceSource,
} from './contract.js';
import { isCredentialPath, runAsyncCommand, runGit } from './project-read.js';

export interface RecordTrajectoryOptions {
  readonly beadsFile?: string;
  readonly ghIssuesFile?: string;
  readonly ghPrsFile?: string;
  readonly noLiveTrackers?: boolean;
  readonly closedDays?: number;
  readonly now?: () => string;
}

export type RecordTrajectoryResult =
  | {
      readonly ok: true;
      readonly outDir: string;
      readonly dataPath: string;
      readonly record: SurfaceRecord;
    }
  | {
      readonly ok: false;
      readonly exitCode: 1 | 2;
      readonly error: string;
    };

export type LinkTrajectoryResult =
  | {
      readonly ok: true;
      readonly outDir: string;
      readonly dataPath: string;
      readonly record: SurfaceRecord;
      readonly linkedServes: number;
      readonly linkedTouches: number;
      readonly preservedRequires: number;
    }
  | {
      readonly ok: false;
      readonly exitCode: 1 | 2;
      readonly error: string;
    };

export interface OpenDependencyMetrics {
  readonly openIds: readonly string[];
  readonly clearsCount: ReadonlyMap<string, number>;
  readonly directDependents: ReadonlyMap<string, readonly string[]>;
  readonly openPrereqs: ReadonlyMap<string, readonly string[]>;
  readonly topBottleneckId: string | null;
}

type WorkState =
  | 'proposed'
  | 'planned'
  | 'ready'
  | 'active'
  | 'blocked'
  | 'review'
  | 'deferred'
  | 'closed'
  | 'unknown';

type InRevisionState = 'yes' | 'no' | 'none yet' | 'unknown';

interface GitLogCommit {
  readonly sha: string;
  readonly shortSha: string;
  readonly date: string;
  readonly subject: string;
}

interface ParsedTrackerItem {
  readonly id: string;
  readonly tracker: 'beads' | 'gh-issues' | 'gh-prs';
  readonly nativeId: string;
  readonly title: string;
  readonly sourceRef: string;
  readonly rawStatus: string;
  readonly issueType?: string;
  readonly isDraft?: boolean;
  readonly isMerged?: boolean;
  readonly reason: string;
  readonly waitsOn: string;
  readonly opened: string;
  readonly changed: string;
  readonly closed: string;
  readonly labels: readonly string[];
  readonly candidateShas: readonly string[];
  readonly rawRequiresRefs: readonly { readonly kind: 'beads' | 'gh'; readonly target: string }[];
  state: WorkState;
}

const DEFAULT_CLOSED_DAYS = 30;
const MAX_JSON_FILE_BYTES = 32 * 1024 * 1024;
const GH_LIST_LIMIT = 5000;
const GIT_LOG_LIMIT = 100;
const GIT_FALLBACK_WINDOW_CAP = 25;
const GIT_FALLBACK_LATEST_CAP = 20;
const SAFE_ID_CHAR_RE = /^[A-Za-z0-9._~/:-]$/u;
const HEX_SHA_RE = /^[0-9a-f]{7,40}$/iu;
const COMMIT_CUE_RE = /\b(?:commit|merged|landed|fixed\s+in|closed\s+by|sha|rev(?:ision)?|cherry-picked)\b/iu;
const HEX_TOKEN_RE = /\b([0-9a-f]{7,40})\b/giu;
const GH_DEP_CUE_RE = /\b(?:blocked\s+by|depends\s+on|requires)\s+(#\d+(?:\s*(?:,|\band\b)\s*#\d+)*)/giu;
const WAITS_ON_TEXT_RE = /\b(?:waits?\s+on|waiting\s+on|blocked\s+on)\s*:\s*([^\n.;!?]{2,140})/iu;
const DECLARED_ID_RE = /\b([A-Z]{2,8}(?:-[A-Z]{2,6})?-\d+[A-Za-z0-9.-]*)\b/gu;
const TECHNICAL_STANDARD_PREFIX_RE =
  /^(?:UTF|SHA|MD|HTTP|HTTPS|TLS|SSL|ISO|IEC|IEEE|WCAG|HTML|CSS|ES|ECMA|AES|RSA|HMAC|PKCS|CVE|CWE|CVSS|GHSA|BASE|OAUTH|SAML|POSIX|ANSI|ASCII|X)-\d/iu;
const IETF_RFC_RE = /^RFC-[1-9]\d{2,4}(?:[.-].*)?$/iu;

let compiledSecretDetectors: ReturnType<typeof compileDetectors> | undefined;

/** Fail-closed SEC-5 detector check over tracker or commit text. */
function containsSecret(text: string): boolean {
  try {
    compiledSecretDetectors ??= compileDetectors(PWB_SECRET_POLICY);
    return detectSecrets(compiledSecretDetectors, text) !== undefined;
  } catch {
    return true;
  }
}

function isTechnicalStandardToken(token: string): boolean {
  return TECHNICAL_STANDARD_PREFIX_RE.test(token) || IETF_RFC_RE.test(token);
}

function stripLeadingNonJsonPreamble(raw: string): string {
  const trimmed = raw.trimStart();
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) return trimmed;
  const lines = raw.split(/\r?\n/u);
  for (let i = 0; i < lines.length; i += 1) {
    const t = lines[i]!.trimStart();
    if (t.startsWith('[') || t.startsWith('{')) {
      return lines.slice(i).join('\n');
    }
  }
  return trimmed;
}

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'does', 'each', 'every',
  'for', 'from', 'get', 'has', 'have', 'in', 'into', 'is', 'it', 'its', 'make', 'may',
  'more', 'must', 'new', 'no', 'not', 'of', 'on', 'only', 'or', 'out', 'over', 'run',
  'set', 'shall', 'should', 'that', 'the', 'their', 'this', 'to', 'under', 'use', 'via',
  'we', 'when', 'will', 'with', 'without', 'add', 'fix', 'update', 'implement', 'support',
  'work', 'item', 'items', 'goal', 'goals', 'part', 'parts', 'project', 'system', 'task',
  'issue', 'issues', 'feature', 'change', 'changes', 'code', 'file', 'files', 'test', 'tests',
]);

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

/** Percent-encode characters outside `[A-Za-z0-9._~/:-]` per site-contract.md. */
function encodeIdSegment(raw: string): string {
  const wellFormed = toWellFormedString(raw);
  let out = '';
  for (const ch of wellFormed) {
    out += SAFE_ID_CHAR_RE.test(ch) ? ch : encodeURIComponent(ch);
  }
  return out;
}

function defaultNow(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/u, 'Z');
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function readJsonFromDisk(filePath: string): { readonly ok: true; readonly data: unknown } | { readonly ok: false; readonly error: string } {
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

function loadValidatedCapture(
  projectPath: string,
  outDir: string,
): { readonly ok: true; readonly outReal: string; readonly capture: CaptureRecord } | { readonly ok: false; readonly exitCode: 1 | 2; readonly error: string } {
  const outIntent = resolvePathIntent(path.resolve(outDir));
  if (!outIntent.resolved) {
    return { ok: false, exitCode: 2, error: `output directory cannot be resolved (${outIntent.reason}): ${outIntent.detail}` };
  }
  const outReal = outIntent.realPath;
  const captureRaw = readJsonFromDisk(path.join(outReal, 'data', 'capture.json'));
  if (!captureRaw.ok) {
    return { ok: false, exitCode: 2, error: captureRaw.error };
  }
  const validated = validateCaptureRecord(captureRaw.data);
  if (!validated.ok) {
    return { ok: false, exitCode: 2, error: `capture.json invalid: ${validated.errors.join('; ')}` };
  }
  const capture = validated.value;
  const projectIntent = resolvePathIntent(path.resolve(projectPath));
  if (!projectIntent.resolved) {
    return { ok: false, exitCode: 2, error: `project path cannot be resolved (${projectIntent.reason}): ${projectIntent.detail}` };
  }
  const captureProjIntent = resolvePathIntent(path.resolve(capture.project.path));
  if (!captureProjIntent.resolved) {
    return {
      ok: false,
      exitCode: 2,
      error: `capture.project.path cannot be resolved (${captureProjIntent.reason}): ${captureProjIntent.detail}`,
    };
  }
  if (projectIntent.realPath !== captureProjIntent.realPath) {
    return {
      ok: false,
      exitCode: 2,
      error: `project path ${projectIntent.realPath} does not match capture.project.path ${captureProjIntent.realPath}`,
    };
  }
  return { ok: true, outReal, capture };
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function extractConciseSentence(candidates: readonly (string | undefined)[]): string {
  for (const raw of candidates) {
    if (raw === undefined) continue;
    const cleaned = raw
      .replace(/```[\s\S]*?```/gu, ' ')
      .replace(/\r?\n+/gu, '\n')
      .split('\n')
      .map((line) => line.replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|>\s*)/u, '').trim())
      .find((line) => line.length > 0);
    if (cleaned === undefined) continue;
    const normalized = cleaned.replace(/\s+/gu, ' ').trim();
    if (normalized.length === 0) continue;
    const sentenceMatch = /^(.+?[.!?])(?:\s|$)/u.exec(normalized);
    const sentence = sentenceMatch !== null ? sentenceMatch[1]! : normalized;
    if (sentence.length <= 240) return sentence;
    return `${sentence.slice(0, 237).trimEnd()}...`;
  }
  return 'unknown';
}

function extractLabels(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string') {
      const trimmed = entry.trim();
      if (trimmed.length > 0) out.push(trimmed);
    } else if (isRecord(entry)) {
      const name = asNonEmptyString(entry['name']);
      if (name !== undefined) out.push(name);
    }
  }
  return [...new Set(out)];
}

function extractWaitsOn(labels: readonly string[], texts: readonly (string | undefined)[]): string {
  for (const label of labels) {
    const lower = label.toLowerCase();
    if (lower === 'owner-decision' || lower === 'needs-owner' || lower === 'no-dispatch') {
      return label;
    }
    if (lower.startsWith('blocked-on:') || lower.startsWith('waits-on:') || lower.startsWith('waiting-on:')) {
      const val = label.slice(label.indexOf(':') + 1).trim();
      return val.length > 0 ? val : label;
    }
    if (lower === 'blocked-on') return label;
  }
  for (const text of texts) {
    if (text === undefined) continue;
    const match = WAITS_ON_TEXT_RE.exec(text);
    if (match !== null) {
      const target = match[1]!.replace(/\s+/gu, ' ').trim();
      if (target.length > 0) return target;
    }
  }
  return 'unknown';
}

function extractCueShas(texts: readonly (string | undefined)[]): string[] {
  const shas: string[] = [];
  for (const text of texts) {
    if (text === undefined) continue;
    for (const line of text.split(/\r?\n/u)) {
      if (!COMMIT_CUE_RE.test(line)) continue;
      for (const match of line.matchAll(HEX_TOKEN_RE)) {
        const candidate = match[1]!.toLowerCase();
        // Skip 7-8 digit pure dates like 20261226 unless at least 9 chars or contains a-f.
        if (/^\d{7,8}$/u.test(candidate)) continue;
        shas.push(candidate);
      }
    }
  }
  return [...new Set(shas)];
}

function extractGhRequires(body: string | undefined): readonly { readonly kind: 'gh'; readonly target: string }[] {
  if (body === undefined || body.trim().length === 0) return [];
  const targets = new Set<string>();
  // Strip fenced code blocks so example text in docs/code fences never creates false requires edges.
  const stripped = body.replace(/```[\s\S]*?```/gu, ' ');
  for (const match of stripped.matchAll(GH_DEP_CUE_RE)) {
    const group = match[1]!;
    for (const numMatch of group.matchAll(/#(\d+)/gu)) {
      targets.add(numMatch[1]!);
    }
  }
  return [...targets].map((target) => ({ kind: 'gh' as const, target }));
}

function extractItemsArray(parsed: unknown, keys: readonly string[]): readonly unknown[] | null {
  if (Array.isArray(parsed)) return parsed;
  if (isRecord(parsed)) {
    for (const key of keys) {
      if (Array.isArray(parsed[key])) return parsed[key] as readonly unknown[];
    }
  }
  return null;
}

function readFixtureArray(
  filePath: string,
  sourceId: string,
  containerKeys: readonly string[],
  readAt: string,
): { readonly source: SurfaceSource; readonly rows: readonly unknown[] | null } {
  if (isCredentialPath(filePath)) {
    return {
      source: {
        id: sourceId,
        locator: filePath,
        status: 'withheld',
        reason: 'Credential-bearing path is withheld without opening under site-contract secret rules.',
      },
      rows: null,
    };
  }
  const intent = resolvePathIntent(path.resolve(filePath));
  if (!intent.resolved) {
    return {
      source: {
        id: sourceId,
        locator: filePath,
        status: 'unreadable',
        reason: `Fixture path cannot be resolved (${intent.reason}): ${intent.detail}`,
      },
      rows: null,
    };
  }
  if (isCredentialPath(intent.realPath)) {
    return {
      source: {
        id: sourceId,
        locator: filePath,
        status: 'withheld',
        reason: 'Credential-bearing target path is withheld without opening under site-contract secret rules.',
      },
      rows: null,
    };
  }
  const read = readJsonFromDisk(intent.realPath);
  if (!read.ok) {
    return {
      source: { id: sourceId, locator: filePath, status: 'unreadable', reason: read.error },
      rows: null,
    };
  }
  const rows = extractItemsArray(read.data, containerKeys);
  if (rows === null) {
    return {
      source: {
        id: sourceId,
        locator: filePath,
        status: 'unreadable',
        reason: `Expected JSON array or object containing one of [${containerKeys.join(', ')}].`,
      },
      rows: null,
    };
  }
  return {
    source: { id: sourceId, locator: filePath, status: 'read', readAt },
    rows,
  };
}

function parseBeadsItems(rows: readonly unknown[]): ParsedTrackerItem[] {
  const items: ParsedTrackerItem[] = [];
  const seenIds = new Set<string>();
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const rawId = asNonEmptyString(row['id']);
    if (rawId === undefined) continue;
    const entityId = `work:bd/${encodeIdSegment(rawId)}`;
    if (seenIds.has(entityId)) continue;
    seenIds.add(entityId);

    const title = asNonEmptyString(row['title']) ?? rawId;
    const rawStatus = asNonEmptyString(row['status']) ?? 'unknown';
    const issueType = asNonEmptyString(row['issue_type']);
    const description = asNonEmptyString(row['description']);
    const notes = asNonEmptyString(row['notes']);
    const closeReason = asNonEmptyString(row['close_reason']);
    const labels = extractLabels(row['labels']);
    const reason = extractConciseSentence([description, notes, closeReason]);
    const waitsOn = extractWaitsOn(labels, [description, notes, title]);
    const opened = asNonEmptyString(row['created_at']) ?? 'unknown';
    const changed = asNonEmptyString(row['updated_at']) ?? 'unknown';
    const closed = asNonEmptyString(row['closed_at']) ?? 'unknown';
    const candidateShas = extractCueShas([closeReason, notes, description]);

    const rawRequiresRefs: { readonly kind: 'beads'; readonly target: string }[] = [];
    const seenDeps = new Set<string>();
    const deps = row['dependencies'];
    if (Array.isArray(deps)) {
      for (const dep of deps) {
        if (!isRecord(dep)) continue;
        const depType = asNonEmptyString(dep['type']) ?? asNonEmptyString(dep['dependency_type']);
        if (depType !== 'blocks') continue;
        const depIssueId = asNonEmptyString(dep['issue_id']);
        if (depIssueId !== undefined && depIssueId !== rawId) continue;
        const target = asNonEmptyString(dep['depends_on_id']) ?? asNonEmptyString(dep['id']);
        if (target === undefined || target === rawId || seenDeps.has(target)) continue;
        seenDeps.add(target);
        rawRequiresRefs.push({ kind: 'beads', target });
      }
    }

    items.push({
      id: entityId,
      tracker: 'beads',
      nativeId: rawId,
      title,
      sourceRef: `beads#${rawId}`,
      rawStatus,
      issueType,
      reason,
      waitsOn,
      opened,
      changed,
      closed,
      labels,
      candidateShas,
      rawRequiresRefs,
      state: 'unknown',
    });
  }
  return items;
}

function parseGhIssuesItems(rows: readonly unknown[]): ParsedTrackerItem[] {
  const items: ParsedTrackerItem[] = [];
  const seenIds = new Set<string>();
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const numRaw = row['number'];
    const num = typeof numRaw === 'number' && Number.isSafeInteger(numRaw) && numRaw > 0
      ? String(numRaw)
      : typeof numRaw === 'string' && /^\d+$/u.test(numRaw.trim())
        ? numRaw.trim()
        : undefined;
    if (num === undefined) continue;
    const entityId = `work:gh/${num}`;
    if (seenIds.has(entityId)) continue;
    seenIds.add(entityId);

    const title = asNonEmptyString(row['title']) ?? `#${num}`;
    const stateRaw = asNonEmptyString(row['state']) ?? 'unknown';
    const stateReason = asNonEmptyString(row['stateReason']);
    const trackerState = stateReason !== undefined && stateRaw.toUpperCase() === 'CLOSED'
      ? `${stateRaw} (${stateReason})`
      : stateRaw;
    const body = asNonEmptyString(row['body']);
    const labels = extractLabels(row['labels']);
    const reason = extractConciseSentence([body]);
    const waitsOn = extractWaitsOn(labels, [body, title]);
    const opened = asNonEmptyString(row['createdAt']) ?? 'unknown';
    const changed = asNonEmptyString(row['updatedAt']) ?? 'unknown';
    const closed = asNonEmptyString(row['closedAt']) ?? 'unknown';
    const candidateShas = extractCueShas([body]);
    const rawRequiresRefs = extractGhRequires(body);

    items.push({
      id: entityId,
      tracker: 'gh-issues',
      nativeId: num,
      title,
      sourceRef: `gh-issues#${num}`,
      rawStatus: trackerState,
      reason,
      waitsOn,
      opened,
      changed,
      closed,
      labels,
      candidateShas,
      rawRequiresRefs,
      state: 'unknown',
    });
  }
  return items;
}

function parseGhPrsItems(rows: readonly unknown[]): ParsedTrackerItem[] {
  const items: ParsedTrackerItem[] = [];
  const seenIds = new Set<string>();
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const numRaw = row['number'];
    const num = typeof numRaw === 'number' && Number.isSafeInteger(numRaw) && numRaw > 0
      ? String(numRaw)
      : typeof numRaw === 'string' && /^\d+$/u.test(numRaw.trim())
        ? numRaw.trim()
        : undefined;
    if (num === undefined) continue;
    const entityId = `work:gh/pr-${num}`;
    if (seenIds.has(entityId)) continue;
    seenIds.add(entityId);

    const title = asNonEmptyString(row['title']) ?? `PR #${num}`;
    const stateRaw = asNonEmptyString(row['state']) ?? 'unknown';
    const isDraft = row['isDraft'] === true;
    const mergedAt = asNonEmptyString(row['mergedAt']);
    const isMerged = mergedAt !== undefined || stateRaw.toUpperCase() === 'MERGED';
    const trackerState = stateRaw.toUpperCase() === 'OPEN' && isDraft ? `${stateRaw} (draft)` : stateRaw;
    const body = asNonEmptyString(row['body']);
    const labels = extractLabels(row['labels']);
    const reason = extractConciseSentence([body]);
    const waitsOn = extractWaitsOn(labels, [body, title]);
    const opened = asNonEmptyString(row['createdAt']) ?? 'unknown';
    const changed = asNonEmptyString(row['updatedAt']) ?? 'unknown';
    const closed = mergedAt ?? asNonEmptyString(row['closedAt']) ?? 'unknown';

    const shas: string[] = [];
    const mergeCommit = row['mergeCommit'];
    if (isRecord(mergeCommit)) {
      const oid = asNonEmptyString(mergeCommit['oid']);
      if (oid !== undefined && HEX_SHA_RE.test(oid)) {
        shas.push(oid.toLowerCase());
      }
    } else if (typeof mergeCommit === 'string' && HEX_SHA_RE.test(mergeCommit.trim())) {
      shas.push(mergeCommit.trim().toLowerCase());
    }
    for (const cueSha of extractCueShas([body])) {
      if (!shas.includes(cueSha)) shas.push(cueSha);
    }

    const rawRequiresRefs = extractGhRequires(body);

    items.push({
      id: entityId,
      tracker: 'gh-prs',
      nativeId: num,
      title,
      sourceRef: `gh-prs#${num}`,
      rawStatus: trackerState,
      isDraft,
      isMerged,
      reason,
      waitsOn,
      opened,
      changed,
      closed,
      labels,
      candidateShas: shas,
      rawRequiresRefs,
      state: 'unknown',
    });
  }
  return items;
}

function initialWorkState(item: ParsedTrackerItem): WorkState {
  const lower = item.rawStatus.toLowerCase();
  if (item.tracker === 'gh-prs') {
    if (item.isMerged || lower.startsWith('merged') || lower.startsWith('closed')) return 'closed';
    if (lower.startsWith('open')) return item.isDraft ? 'active' : 'review';
    return 'unknown';
  }
  if (item.tracker === 'gh-issues') {
    if (lower.startsWith('closed')) return 'closed';
    const labelSet = new Set(item.labels.map((l) => l.toLowerCase()));
    if (labelSet.has('deferred') || labelSet.has('postponed') || labelSet.has('wontfix')) return 'deferred';
    if (labelSet.has('blocked')) return 'blocked';
    if (labelSet.has('in-progress') || labelSet.has('in progress') || labelSet.has('active') || labelSet.has('wip')) {
      return 'active';
    }
    if (labelSet.has('review') || labelSet.has('in-review') || labelSet.has('needs-review')) return 'review';
    if (labelSet.has('proposed') || labelSet.has('proposal') || labelSet.has('rfc')) return 'proposed';
    if (lower.startsWith('open')) {
      return item.waitsOn !== 'unknown' ? 'planned' : 'ready';
    }
    return 'unknown';
  }
  // Beads status mapping
  if (lower === 'closed' || lower === 'tombstone') return 'closed';
  if (lower === 'deferred') return 'deferred';
  if (lower === 'blocked') return 'blocked';
  if (lower === 'in_progress' || lower === 'in-progress' || lower === 'active') return 'active';
  if (lower === 'review' || lower === 'in_review' || lower === 'in-review') return 'review';
  if (lower === 'proposed') return 'proposed';
  if (lower === 'planned') return 'planned';
  if (lower === 'open' || lower === 'ready' || lower === 'todo' || lower === 'new') {
    if (item.issueType?.toLowerCase() === 'epic' || item.waitsOn !== 'unknown') return 'planned';
    return 'ready';
  }
  return 'unknown';
}

function isOpenWorkState(state: string): boolean {
  return state !== 'closed' && state !== 'deferred';
}

/** Cycle-safe open dependency reach (`clearsCount`) and top bottleneck computation. */
export function computeOpenDependencyMetrics(
  entities: readonly SurfaceEntity[],
  links: readonly SurfaceLink[],
): OpenDependencyMetrics {
  const openEntities = entities.filter((e) => {
    const state = unwrapFact(e.facts['state']);
    return typeof state !== 'string' || isOpenWorkState(state);
  });
  const openIds = openEntities.map((e) => e.id).sort();
  const openSet = new Set(openIds);

  const prereqSets = new Map<string, Set<string>>();
  const depSets = new Map<string, Set<string>>();
  for (const id of openIds) {
    prereqSets.set(id, new Set());
    depSets.set(id, new Set());
  }

  for (const link of links) {
    if (link.relation !== 'requires') continue;
    if (link.from === link.to) continue;
    if (!openSet.has(link.from) || !openSet.has(link.to)) continue;
    prereqSets.get(link.from)!.add(link.to);
    depSets.get(link.to)!.add(link.from);
  }

  const clearsCount = new Map<string, number>();
  const directDependents = new Map<string, readonly string[]>();
  const openPrereqs = new Map<string, readonly string[]>();

  for (const id of openIds) {
    openPrereqs.set(id, [...prereqSets.get(id)!].sort());
    directDependents.set(id, [...depSets.get(id)!].sort());

    // Cycle-safe BFS over reverse dependency edges.
    const visited = new Set<string>();
    const queue: string[] = [...depSets.get(id)!];
    while (queue.length > 0) {
      const next = queue.shift()!;
      if (next === id || visited.has(next)) continue;
      visited.add(next);
      for (const upstream of depSets.get(next) ?? []) {
        if (upstream !== id && !visited.has(upstream)) queue.push(upstream);
      }
    }
    clearsCount.set(id, visited.size);
  }

  let topBottleneckId: string | null = null;
  let topScore = 0;
  for (const id of openIds) {
    const score = clearsCount.get(id) ?? 0;
    if (score <= 0) continue;
    if (topBottleneckId === null || score > topScore) {
      topBottleneckId = id;
      topScore = score;
      continue;
    }
    if (score === topScore) {
      const aDirect = directDependents.get(id)!.length;
      const bDirect = directDependents.get(topBottleneckId)!.length;
      if (aDirect > bDirect) {
        topBottleneckId = id;
        continue;
      }
      if (aDirect === bDirect) {
        const aUnblocked = openPrereqs.get(id)!.length === 0 ? 1 : 0;
        const bUnblocked = openPrereqs.get(topBottleneckId)!.length === 0 ? 1 : 0;
        if (aUnblocked > bUnblocked || (aUnblocked === bUnblocked && id < topBottleneckId)) {
          topBottleneckId = id;
        }
      }
    }
  }

  return { openIds, clearsCount, directDependents, openPrereqs, topBottleneckId };
}

async function readGitLog(projectPath: string, revision: string): Promise<{
  readonly source: SurfaceSource;
  readonly commits: readonly GitLogCommit[];
}> {
  const res = await runGit(
    projectPath,
    ['log', '-n', String(GIT_LOG_LIMIT), '--date=iso-strict', '--format=%H%x1f%aI%x1f%s%x1e', revision],
    20_000,
  );
  if (res.code !== 0) {
    return {
      source: {
        id: 'git-log',
        locator: `git log (${revision.slice(0, 12)})`,
        status: 'unreadable',
        reason: res.stderr || `git log exited with code ${String(res.code)}.`,
      },
      commits: [],
    };
  }
  const commits: GitLogCommit[] = [];
  for (const rawRecord of res.stdout.split('\x1e')) {
    const trimmed = rawRecord.trim();
    if (trimmed.length === 0) continue;
    const parts = trimmed.split('\x1f');
    const sha = parts[0]?.trim().toLowerCase() ?? '';
    const date = parts[1]?.trim() ?? 'unknown';
    const subject = parts[2]?.trim() ?? '';
    if (!HEX_SHA_RE.test(sha)) continue;
    commits.push({ sha, shortSha: sha.slice(0, 12), date, subject });
  }
  return {
    source: {
      id: 'git-log',
      locator: `git log (${revision.slice(0, 12)})`,
      status: 'read',
    },
    commits,
  };
}

function subjectMentionsNativeId(subject: string, tracker: 'beads' | 'gh-issues' | 'gh-prs', nativeId: string): boolean {
  if (tracker === 'beads') {
    const re = new RegExp(`(?<![A-Za-z0-9_-])${escapeRegExp(nativeId)}(?![A-Za-z0-9_-]|\\.[0-9])`, 'iu');
    return re.test(subject);
  }
  const ghRe = new RegExp(`(?<![A-Za-z0-9_])(?:#|gh-)${escapeRegExp(nativeId)}(?![0-9])`, 'iu');
  return ghRe.test(subject);
}

async function isGitHubOrigin(projectPath: string): Promise<boolean> {
  const res = await runGit(projectPath, ['remote', 'get-url', 'origin'], 10_000);
  if (res.code !== 0) return false;
  return /github\.com[:/]/iu.test(res.stdout.trim());
}

/**
 * Import work items from Beads, GitHub Issues/PRs, and Git commit history into `<out>/data/trajectory.json`.
 */
export async function recordTrajectory(
  projectPath: string,
  outDir: string,
  options: RecordTrajectoryOptions = {},
): Promise<RecordTrajectoryResult> {
  const loaded = loadValidatedCapture(projectPath, outDir);
  if (!loaded.ok) return loaded;
  const { outReal, capture } = loaded;

  const closedDays = options.closedDays ?? DEFAULT_CLOSED_DAYS;
  if (!Number.isFinite(closedDays) || closedDays < 0) {
    return { ok: false, exitCode: 2, error: `closedDays must be a non-negative finite number, got ${String(closedDays)}` };
  }
  const nowFn = options.now ?? defaultNow;
  const sources: SurfaceSource[] = [];
  const allItems: ParsedTrackerItem[] = [];

  // 1. Beads importer
  if (options.beadsFile !== undefined) {
    const res = readFixtureArray(options.beadsFile, 'beads', ['issues', 'items'], nowFn());
    sources.push(res.source);
    if (res.rows !== null) allItems.push(...parseBeadsItems(res.rows));
  } else if (options.noLiveTrackers === true) {
    sources.push({
      id: 'beads',
      locator: 'Beads tracker (bd)',
      status: 'not-attempted',
      reason: 'Live tracker reads disabled (--no-live-trackers).',
    });
  } else {
    let hasBeadsDir = false;
    try {
      hasBeadsDir = fs.statSync(path.join(capture.project.path, '.beads')).isDirectory();
    } catch {
      hasBeadsDir = false;
    }
    if (!hasBeadsDir) {
      sources.push({
        id: 'beads',
        locator: 'Beads tracker (bd)',
        status: 'absent',
        reason: 'No .beads directory exists in the project.',
      });
    } else {
      const cmd = await runAsyncCommand(
        'bd',
        ['--readonly', '--sandbox', 'list', '--all', '-n', '0', '--flat', '--long', '--json'],
        capture.project.path,
        30_000,
      );
      if (cmd.code !== 0) {
        sources.push({
          id: 'beads',
          locator: 'Beads tracker (bd)',
          status: 'unreadable',
          reason: cmd.stderr || `bd exited with code ${String(cmd.code)}.`,
        });
      } else {
        try {
          const parsed = JSON.parse(stripLeadingNonJsonPreamble(cmd.stdout)) as unknown;
          const rows = extractItemsArray(parsed, ['issues', 'items']);
          if (rows === null) {
            sources.push({
              id: 'beads',
              locator: 'Beads tracker (bd)',
              status: 'unreadable',
              reason: 'bd --json output was neither an array nor { issues: [...] }.',
            });
          } else {
            sources.push({
              id: 'beads',
              locator: 'Beads tracker (bd)',
              status: 'read',
              readAt: nowFn(),
            });
            allItems.push(...parseBeadsItems(rows));
          }
        } catch (cause) {
          sources.push({
            id: 'beads',
            locator: 'Beads tracker (bd)',
            status: 'unreadable',
            reason: `Failed to parse bd JSON output: ${cause instanceof Error ? cause.message : String(cause)}`,
          });
        }
      }
    }
  }

  // Determine GitHub origin once if needed for live gh queries.
  let ghOriginChecked: boolean | null = null;
  const checkGhOrigin = async (): Promise<boolean> => {
    if (ghOriginChecked !== null) return ghOriginChecked;
    if (capture.project.kind !== 'git') {
      ghOriginChecked = false;
      return false;
    }
    ghOriginChecked = await isGitHubOrigin(capture.project.path);
    return ghOriginChecked;
  };

  // 2. GitHub Issues importer
  if (options.ghIssuesFile !== undefined) {
    const res = readFixtureArray(options.ghIssuesFile, 'gh-issues', ['issues', 'items'], nowFn());
    if (res.rows !== null && res.rows.length >= GH_LIST_LIMIT) {
      sources.push({
        ...res.source,
        status: 'partial',
        reason: `Reached the ${GH_LIST_LIMIT}-item GitHub issues limit; additional issues may exist.`,
      });
    } else {
      sources.push(res.source);
    }
    if (res.rows !== null) allItems.push(...parseGhIssuesItems(res.rows));
  } else if (options.noLiveTrackers === true) {
    sources.push({
      id: 'gh-issues',
      locator: 'GitHub issues (gh)',
      status: 'not-attempted',
      reason: 'Live tracker reads disabled (--no-live-trackers).',
    });
  } else if (!(await checkGhOrigin())) {
    sources.push({
      id: 'gh-issues',
      locator: 'GitHub issues (gh)',
      status: 'absent',
      reason: 'Project has no GitHub origin remote.',
    });
  } else {
    const cmd = await runAsyncCommand(
      'gh',
      [
        'issue',
        'list',
        '--state',
        'all',
        '--limit',
        String(GH_LIST_LIMIT),
        '--json',
        'number,title,state,stateReason,labels,createdAt,updatedAt,closedAt,body',
      ],
      capture.project.path,
      30_000,
    );
    if (cmd.code !== 0) {
      sources.push({
        id: 'gh-issues',
        locator: 'GitHub issues (gh)',
        status: 'unreadable',
        reason: cmd.stderr || `gh issue list exited with code ${String(cmd.code)}.`,
      });
    } else {
      try {
        const parsed = JSON.parse(cmd.stdout) as unknown;
        const rows = extractItemsArray(parsed, ['issues', 'items']);
        if (rows === null) {
          sources.push({
            id: 'gh-issues',
            locator: 'GitHub issues (gh)',
            status: 'unreadable',
            reason: 'gh issue list output was not a JSON array.',
          });
        } else if (rows.length >= GH_LIST_LIMIT) {
          sources.push({
            id: 'gh-issues',
            locator: 'GitHub issues (gh)',
            status: 'partial',
            reason: `Reached the ${GH_LIST_LIMIT}-item GitHub issues limit; additional issues may exist.`,
            readAt: nowFn(),
          });
          allItems.push(...parseGhIssuesItems(rows));
        } else {
          sources.push({
            id: 'gh-issues',
            locator: 'GitHub issues (gh)',
            status: 'read',
            readAt: nowFn(),
          });
          allItems.push(...parseGhIssuesItems(rows));
        }
      } catch (cause) {
        sources.push({
          id: 'gh-issues',
          locator: 'GitHub issues (gh)',
          status: 'unreadable',
          reason: `Failed to parse gh issue list JSON: ${cause instanceof Error ? cause.message : String(cause)}`,
        });
      }
    }
  }

  // 3. GitHub PRs importer
  if (options.ghPrsFile !== undefined) {
    const res = readFixtureArray(options.ghPrsFile, 'gh-prs', ['pullRequests', 'prs', 'items'], nowFn());
    if (res.rows !== null && res.rows.length >= GH_LIST_LIMIT) {
      sources.push({
        ...res.source,
        status: 'partial',
        reason: `Reached the ${GH_LIST_LIMIT}-item GitHub pull requests limit; additional pull requests may exist.`,
      });
    } else {
      sources.push(res.source);
    }
    if (res.rows !== null) allItems.push(...parseGhPrsItems(res.rows));
  } else if (options.noLiveTrackers === true) {
    sources.push({
      id: 'gh-prs',
      locator: 'GitHub pull requests (gh)',
      status: 'not-attempted',
      reason: 'Live tracker reads disabled (--no-live-trackers).',
    });
  } else if (!(await checkGhOrigin())) {
    sources.push({
      id: 'gh-prs',
      locator: 'GitHub pull requests (gh)',
      status: 'absent',
      reason: 'Project has no GitHub origin remote.',
    });
  } else {
    const cmd = await runAsyncCommand(
      'gh',
      [
        'pr',
        'list',
        '--state',
        'all',
        '--limit',
        String(GH_LIST_LIMIT),
        '--json',
        'number,title,state,isDraft,mergedAt,mergeCommit,createdAt,updatedAt,closedAt,labels,body',
      ],
      capture.project.path,
      30_000,
    );
    if (cmd.code !== 0) {
      sources.push({
        id: 'gh-prs',
        locator: 'GitHub pull requests (gh)',
        status: 'unreadable',
        reason: cmd.stderr || `gh pr list exited with code ${String(cmd.code)}.`,
      });
    } else {
      try {
        const parsed = JSON.parse(cmd.stdout) as unknown;
        const rows = extractItemsArray(parsed, ['pullRequests', 'prs', 'items']);
        if (rows === null) {
          sources.push({
            id: 'gh-prs',
            locator: 'GitHub pull requests (gh)',
            status: 'unreadable',
            reason: 'gh pr list output was not a JSON array.',
          });
        } else if (rows.length >= GH_LIST_LIMIT) {
          sources.push({
            id: 'gh-prs',
            locator: 'GitHub pull requests (gh)',
            status: 'partial',
            reason: `Reached the ${GH_LIST_LIMIT}-item GitHub pull requests limit; additional pull requests may exist.`,
            readAt: nowFn(),
          });
          allItems.push(...parseGhPrsItems(rows));
        } else {
          sources.push({
            id: 'gh-prs',
            locator: 'GitHub pull requests (gh)',
            status: 'read',
            readAt: nowFn(),
          });
          allItems.push(...parseGhPrsItems(rows));
        }
      } catch (cause) {
        sources.push({
          id: 'gh-prs',
          locator: 'GitHub pull requests (gh)',
          status: 'unreadable',
          reason: `Failed to parse gh pr list JSON: ${cause instanceof Error ? cause.message : String(cause)}`,
        });
      }
    }
  }

  // 4. Git commit history
  let gitCommits: readonly GitLogCommit[] = [];
  if (capture.project.kind === 'git' && capture.revision !== null) {
    const gitLogRes = await readGitLog(capture.project.path, capture.revision);
    sources.push(gitLogRes.source);
    gitCommits = gitLogRes.commits;
  } else {
    sources.push({
      id: 'git-log',
      locator: 'git log',
      status: 'absent',
      reason: 'Plain folder capture has no Git commit history.',
    });
  }

  const trackerSources = sources.filter((s) => s.id === 'beads' || s.id === 'gh-issues' || s.id === 'gh-prs');
  const readTrackerSources = trackerSources.filter((s) => s.status === 'read' || s.status === 'partial');
  const anyTrackerIncomplete = trackerSources.some(
    (s) => s.status === 'partial' || s.status === 'unreadable' || s.status === 'withheld',
  );

  const captureMs = Date.parse(capture.capturedAt);
  const windowStartMs = Number.isFinite(captureMs) ? captureMs - closedDays * 86_400_000 : Number.NaN;

  const entities: SurfaceEntity[] = [];
  const links: SurfaceLink[] = [];
  const leftOut: { readonly what: string; readonly why: string }[] = [];
  const unknowns: { readonly question: string; readonly reason: string }[] = [];
  let withheldFieldsCount = 0;
  const withheldLocations: string[] = [];

  const noteWithheld = (location: string): void => {
    withheldFieldsCount += 1;
    if (!withheldLocations.includes(location)) withheldLocations.push(location);
  };

  const screenOptionalField = (value: string, location: string): string => {
    if (value === 'unknown') return 'unknown';
    if (containsSecret(value)) {
      noteWithheld(location);
      return 'unknown';
    }
    return value;
  };

  const screenLabels = (rawLabels: readonly string[], location: string): string[] => {
    const clean: string[] = [];
    for (const label of rawLabels) {
      if (containsSecret(label)) {
        noteWithheld(location);
      } else {
        clean.push(label);
      }
    }
    return clean;
  };

  let headline: SurfaceRecord['headline'];
  let coverageTotal: number | null;
  let coverageRule: string;

  if (readTrackerSources.length === 0) {
    // Fallback: emit recent Git commits only when no tracker was read.
    if (gitCommits.length > 0) {
      const withinWindow = Number.isFinite(windowStartMs)
        ? gitCommits.filter((c) => {
            const ms = Date.parse(c.date);
            return Number.isFinite(ms) && ms >= windowStartMs;
          })
        : [];
      const selected = withinWindow.length > 0
        ? withinWindow.slice(0, GIT_FALLBACK_WINDOW_CAP)
        : gitCommits.slice(0, GIT_FALLBACK_LATEST_CAP);

      const usedIds = new Set<string>();
      for (const commit of selected) {
        let shortId = commit.shortSha;
        if (usedIds.has(`work:git/${shortId}`)) shortId = commit.sha;
        const id = `work:git/${shortId}`;
        usedIds.add(id);
        const sourceRef = `git-log#${commit.shortSha}`;
        const rawTitle = commit.subject || commit.shortSha;
        const titleWithheld = containsSecret(rawTitle);
        if (titleWithheld) noteWithheld(sourceRef);
        const safeTitle = titleWithheld ? `[Withheld: secret detected in ${sourceRef}]` : rawTitle;
        const safeReason = titleWithheld ? 'unknown' : screenOptionalField(commit.subject || 'unknown', sourceRef);
        entities.push({
          id,
          title: safeTitle,
          label: titleWithheld ? 'unknown' : 'observed',
          ...(titleWithheld ? { reason: 'Title withheld by SEC-5 secret screening.' } : {}),
          sources: [sourceRef],
          facts: {
            state: 'closed',
            trackerState: 'git-commit',
            reason: safeReason,
            waitsOn: 'unknown',
            opened: commit.date,
            changed: commit.date,
            closed: commit.date,
            inRevision: 'yes',
            cost: 'unknown',
            verified: 'unknown',
            commits: [commit.sha],
          },
        });
      }

      if (gitCommits.length > selected.length) {
        leftOut.push({
          what: `${gitCommits.length - selected.length} earlier commits in recent log`,
          why: `Outside the ${closedDays}-day commit fallback cap (up to ${GIT_FALLBACK_WINDOW_CAP} recent commits).`,
        });
      }
      coverageRule = `Git-commit fallback (up to ${GIT_FALLBACK_WINDOW_CAP} commits within ${closedDays} days or latest ${GIT_FALLBACK_LATEST_CAP}) because no issue tracker was read.`;
      coverageTotal = null;
      headline = {
        text: `No issue tracker was read; showing ${entities.length} recent Git commit(s) only. Open work and blockers are unknown.`,
        label: 'unknown',
        reason: 'Beads, GitHub issues, and GitHub pull requests were all absent, unreadable, withheld, or not attempted.',
      };
    } else {
      coverageRule = 'No issue tracker or Git history was read.';
      coverageTotal = null;
      headline = {
        text: 'Work in progress is unknown because no issue tracker or Git commit history was read.',
        label: 'unknown',
        reason: 'All configured tracker sources and Git commit history were absent, unreadable, withheld, or not attempted.',
      };
    }

    unknowns.push({
      question: 'What open work, blockers, or planned items exist outside Git commit history?',
      reason: 'No issue tracker (Beads, GitHub issues, or GitHub pull requests) was read in this run.',
    });
  } else {
    // Resolve initial states across all parsed tracker items.
    for (const item of allItems) {
      item.state = initialWorkState(item);
    }

    const byEntityId = new Map<string, ParsedTrackerItem>(allItems.map((item) => [item.id, item]));
    const beadsByNative = new Map<string, ParsedTrackerItem>();
    const ghIssueByNative = new Map<string, ParsedTrackerItem>();
    const ghPrByNative = new Map<string, ParsedTrackerItem>();
    for (const item of allItems) {
      if (item.tracker === 'beads') beadsByNative.set(item.nativeId, item);
      else if (item.tracker === 'gh-issues') ghIssueByNative.set(item.nativeId, item);
      else if (item.tracker === 'gh-prs') ghPrByNative.set(item.nativeId, item);
    }

    // Resolve explicit recorded `requires` edges across all parsed items.
    const resolvedRequires = new Map<string, string[]>();
    for (const item of allItems) {
      const targets: string[] = [];
      const seen = new Set<string>();
      for (const req of item.rawRequiresRefs) {
        let targetItem: ParsedTrackerItem | undefined;
        if (req.kind === 'beads') {
          targetItem = beadsByNative.get(req.target);
        } else {
          targetItem = ghIssueByNative.get(req.target) ?? ghPrByNative.get(req.target);
        }
        if (targetItem === undefined || targetItem.id === item.id || seen.has(targetItem.id)) continue;
        seen.add(targetItem.id);
        targets.push(targetItem.id);
      }
      targets.sort();
      resolvedRequires.set(item.id, targets);
    }

    // Promote open items with any open `requires` prerequisite to `'blocked'` (per trajectory/SKILL.md).
    for (const item of allItems) {
      if (item.tracker === 'gh-prs') continue;
      if (item.state === 'ready' || item.state === 'planned' || item.state === 'unknown') {
        const reqs = resolvedRequires.get(item.id) ?? [];
        const hasOpenPrereq = reqs.some((targetId) => {
          const target = byEntityId.get(targetId);
          return target !== undefined && isOpenWorkState(target.state);
        });
        if (hasOpenPrereq) {
          item.state = 'blocked';
        }
      }
    }

    // Filter to all non-closed items + closed items within closedDays before capture.capturedAt.
    const includedItems: ParsedTrackerItem[] = [];
    let earlierClosedCount = 0;
    for (const item of allItems) {
      if (item.state !== 'closed') {
        includedItems.push(item);
        continue;
      }
      const dateStr = item.closed !== 'unknown' ? item.closed : item.changed !== 'unknown' ? item.changed : undefined;
      if (dateStr !== undefined && Number.isFinite(windowStartMs)) {
        const ms = Date.parse(dateStr);
        if (Number.isFinite(ms) && ms < windowStartMs) {
          earlierClosedCount += 1;
          continue;
        }
      }
      includedItems.push(item);
    }

    if (earlierClosedCount > 0) {
      leftOut.push({
        what: `${earlierClosedCount} closed items`,
        why: `Closed more than ${closedDays} days before capture.`,
      });
    }

    // Stable deterministic ordering: open before deferred before closed, then by id.
    const stateBucket = (s: WorkState): number => (s === 'closed' ? 2 : s === 'deferred' ? 1 : 0);
    includedItems.sort((a, b) => {
      const bucketDiff = stateBucket(a.state) - stateBucket(b.state);
      if (bucketDiff !== 0) return bucketDiff;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    // Memoized Git commit existence & ancestry checks.
    const existsCache = new Map<string, boolean>();
    const ancestorCache = new Map<string, boolean>();
    const gitLogShaSet = new Set(gitCommits.map((c) => c.sha));

    const checkCommitExists = async (sha: string): Promise<boolean> => {
      const cached = existsCache.get(sha);
      if (cached !== undefined) return cached;
      if (gitLogShaSet.has(sha)) {
        existsCache.set(sha, true);
        return true;
      }
      const res = await runGit(capture.project.path, ['cat-file', '-e', `${sha}^{commit}`], 10_000);
      const ok = res.code === 0;
      existsCache.set(sha, ok);
      return ok;
    };

    const checkIsAncestor = async (sha: string): Promise<boolean> => {
      const cached = ancestorCache.get(sha);
      if (cached !== undefined) return cached;
      if (gitLogShaSet.has(sha)) {
        ancestorCache.set(sha, true);
        return true;
      }
      if (capture.revision === null) return false;
      const res = await runGit(capture.project.path, ['merge-base', '--is-ancestor', sha, capture.revision], 10_000);
      const ok = res.code === 0;
      ancestorCache.set(sha, ok);
      return ok;
    };

    for (const item of includedItems) {
      const matchedShas: string[] = [...item.candidateShas];
      for (const commit of gitCommits) {
        if (subjectMentionsNativeId(commit.subject, item.tracker, item.nativeId)) {
          if (!matchedShas.includes(commit.sha)) matchedShas.push(commit.sha);
        }
      }

      let inRevision: InRevisionState;
      const resolvedShas: string[] = [];
      if (capture.project.kind !== 'git' || capture.revision === null) {
        inRevision = 'unknown';
      } else {
        let anyExisting = false;
        let allAncestors = true;
        for (const sha of matchedShas) {
          const exists = await checkCommitExists(sha);
          if (!exists) continue;
          anyExisting = true;
          resolvedShas.push(sha);
          if (!(await checkIsAncestor(sha))) {
            allAncestors = false;
          }
        }
        if (anyExisting && allAncestors) inRevision = 'yes';
        else if (anyExisting) inRevision = 'no';
        else if (item.state !== 'closed') inRevision = 'none yet';
        else inRevision = 'unknown';
      }

      const titleWithheld = containsSecret(item.title);
      if (titleWithheld) noteWithheld(item.sourceRef);
      const safeTitle = titleWithheld ? `[Withheld: secret detected in ${item.sourceRef}]` : item.title;
      const safeTrackerState = screenOptionalField(item.rawStatus, item.sourceRef);
      const safeReason = screenOptionalField(item.reason, item.sourceRef);
      const safeWaitsOn = screenOptionalField(item.waitsOn, item.sourceRef);
      const safeLabels = screenLabels(item.labels, item.sourceRef);

      const facts: Record<string, unknown> = {
        state: item.state,
        trackerState: safeTrackerState,
        reason: safeReason,
        waitsOn: safeWaitsOn,
        opened: item.opened,
        changed: item.changed,
        closed: item.closed,
        inRevision,
        cost: 'unknown',
        verified: 'unknown',
      };
      if (safeLabels.length > 0) facts['labels'] = safeLabels;
      if (resolvedShas.length > 0) facts['commits'] = resolvedShas;

      entities.push({
        id: item.id,
        title: safeTitle,
        label: titleWithheld ? 'unknown' : 'observed',
        ...(titleWithheld ? { reason: 'Title withheld by SEC-5 secret screening.' } : {}),
        sources: [item.sourceRef],
        facts,
      });
    }

    // Emit recorded `requires` links where both ends are included in entities.
    const includedSet = new Set(entities.map((e) => e.id));
    for (const item of includedItems) {
      for (const targetId of resolvedRequires.get(item.id) ?? []) {
        if (!includedSet.has(targetId)) continue;
        links.push({
          from: item.id,
          relation: 'requires',
          to: targetId,
          label: 'observed',
          sources: [item.sourceRef],
        });
      }
    }
    links.sort((a, b) =>
      a.from !== b.from
        ? a.from < b.from
          ? -1
          : 1
        : a.relation !== b.relation
          ? a.relation < b.relation
            ? -1
            : 1
          : a.to < b.to
            ? -1
            : a.to > b.to
              ? 1
              : 0,
    );

    coverageTotal = anyTrackerIncomplete ? null : allItems.length;
    coverageRule = `all non-closed items, and closed items closed within ${closedDays} days before capture`;

    const metrics = computeOpenDependencyMetrics(entities, links);
    const openCount = metrics.openIds.length;
    const blockedCount = entities.filter((e) => unwrapFact(e.facts['state']) === 'blocked').length;
    const deferredCount = entities.filter((e) => unwrapFact(e.facts['state']) === 'deferred').length;
    const closedShownCount = entities.filter((e) => unwrapFact(e.facts['state']) === 'closed').length;
    const readIds = readTrackerSources.map((s) => s.id);

    if (openCount > 0) {
      if (metrics.topBottleneckId !== null) {
        const topEntity = entities.find((e) => e.id === metrics.topBottleneckId)!;
        const clears = metrics.clearsCount.get(metrics.topBottleneckId) ?? 0;
        headline = {
          text: `${openCount} open item(s) (${blockedCount} blocked); top bottleneck is ${topEntity.id} ("${topEntity.title}"), clearing ${clears} open dependent(s).`,
          label: 'observed',
          sources: readIds,
        };
      } else {
        headline = {
          text: `${openCount} open item(s) (${blockedCount} blocked); no recorded open blocking dependencies.`,
          label: 'observed',
          sources: readIds,
        };
      }
    } else {
      headline = {
        text: `0 open items (${deferredCount} deferred, ${closedShownCount} recently closed).`,
        label: 'observed',
        sources: readIds,
      };
    }

    for (const src of trackerSources) {
      if (src.status === 'partial' || src.status === 'unreadable' || src.status === 'withheld') {
        unknowns.push({
          question: `What work items in ${src.id} were not read completely?`,
          reason: src.reason ?? `Tracker source ${src.id} had status ${src.status}.`,
        });
      }
    }
  }

  // Final SEC-5 check on headline text and withholding disclosure.
  if (containsSecret(headline.text)) {
    noteWithheld('headline');
    headline = {
      text: 'Work summary withheld by SEC-5 secret screening.',
      label: 'unknown',
      reason: 'A secret pattern was detected in headline source text.',
    };
  }
  if (withheldFieldsCount > 0) {
    const sample = withheldLocations.slice(0, 5).join(', ');
    const more = withheldLocations.length > 5 ? `, and ${withheldLocations.length - 5} more` : '';
    sources.push({
      id: 'sec5-screening',
      locator: 'SEC-5 secret screening',
      status: 'withheld',
      reason: `Withheld ${withheldFieldsCount} field(s) matching SEC-5 secret detectors (${sample}${more}).`,
    });
    unknowns.push({
      question: 'What content was withheld from tracker or commit text?',
      reason: `${withheldFieldsCount} tracker or commit field(s) matched SEC-5 secret detectors and were withheld without emitting secret values.`,
    });
  }

  // Always disclose unknown cost and verification evidence.
  unknowns.push({
    question: 'What did this work cost?',
    reason: 'No usage, token, or time-tracking records were read by the Trajectory adapter.',
  });
  unknowns.push({
    question: 'Which closed or merged work items met their declared goals?',
    reason: 'Closed and merged tracker states describe activity, not verified goal achievement.',
  });

  const record: SurfaceRecord = {
    contract: SITE_CONTRACT_VERSION,
    surface: 'trajectory',
    revision: capture.revision,
    headline,
    sources,
    coverage: {
      shown: entities.length,
      total: coverageTotal,
      rule: coverageRule,
      ...(leftOut.length > 0 ? { leftOut } : {}),
    },
    entities,
    links,
    disagreements: [],
    unknowns,
  };

  const validated = validateSurfaceRecord(record, 'trajectory');
  if (!validated.ok) {
    return {
      ok: false,
      exitCode: 1,
      error: `generated trajectory.json failed contract validation: ${validated.errors.join('; ')}`,
    };
  }

  const dataPath = path.join(outReal, 'data', 'trajectory.json');
  writeJsonAtomic(dataPath, validated.value);
  return {
    ok: true,
    outDir: outReal,
    dataPath,
    record: validated.value,
  };
}

function readUsableSibling(
  outReal: string,
  surface: 'polaris' | 'orrery',
  expectedRevision: string | null,
): SurfaceRecord | null {
  const raw = readJsonFromDisk(path.join(outReal, 'data', `${surface}.json`));
  if (!raw.ok) return null;
  const validated = validateSurfaceRecord(raw.data, surface);
  if (!validated.ok) return null;
  if (validated.value.revision !== expectedRevision) return null;
  const hasRead = validated.value.sources.some((s) => s.status === 'read' || s.status === 'partial');
  return hasRead ? validated.value : null;
}

function stemToken(token: string): string {
  if (token.length >= 5 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length >= 5 && token.endsWith('es') && !token.endsWith('ses') && !token.endsWith('zes')) {
    return token.slice(0, -2);
  }
  if (token.length >= 5 && token.endsWith('s') && !token.endsWith('ss') && !token.endsWith('us') && !token.endsWith('is')) {
    return token.slice(0, -1);
  }
  return token;
}

function tokenizeDistinctive(text: string): Set<string> {
  const tokens = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/u)) {
    if (raw.length < 3 || /^\d+$/u.test(raw)) continue;
    const stemmed = stemToken(raw);
    if (STOP_WORDS.has(raw) || STOP_WORDS.has(stemmed)) continue;
    tokens.add(stemmed);
  }
  return tokens;
}

function workLabelsFromEntity(entity: SurfaceEntity): readonly string[] {
  const raw = entity.facts['labels'];
  if (!Array.isArray(raw)) return [];
  return raw.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
}

function workCommitsFromEntity(entity: SurfaceEntity): readonly string[] {
  const shas: string[] = [];
  if (entity.id.startsWith('work:git/')) {
    const idSha = entity.id.slice('work:git/'.length);
    if (HEX_SHA_RE.test(idSha)) shas.push(idSha.toLowerCase());
  }
  const raw = entity.facts['commits'];
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (typeof entry === 'string' && HEX_SHA_RE.test(entry.trim())) {
        const lower = entry.trim().toLowerCase();
        if (!shas.includes(lower)) shas.push(lower);
      }
    }
  }
  const reason = unwrapFact(entity.facts['reason']);
  if (typeof reason === 'string' && reason !== 'unknown') {
    for (const cue of extractCueShas([reason])) {
      if (!shas.includes(cue)) shas.push(cue);
    }
  }
  return shas;
}

function parseNativeIdFromWorkId(workId: string): { readonly tracker: 'beads' | 'gh-issues' | 'gh-prs'; readonly nativeId: string } | null {
  if (workId.startsWith('work:bd/')) {
    const raw = workId.slice('work:bd/'.length);
    try {
      return { tracker: 'beads', nativeId: decodeURIComponent(raw) };
    } catch {
      return { tracker: 'beads', nativeId: raw };
    }
  }
  if (workId.startsWith('work:gh/pr-')) {
    const num = workId.slice('work:gh/pr-'.length);
    if (/^\d+$/u.test(num)) return { tracker: 'gh-prs', nativeId: num };
  } else if (workId.startsWith('work:gh/')) {
    const num = workId.slice('work:gh/'.length);
    if (/^\d+$/u.test(num)) return { tracker: 'gh-issues', nativeId: num };
  }
  return null;
}

function buildGoalExplicitTokens(
  goal: SurfaceEntity,
  goalSourceLocators: ReadonlyMap<string, string>,
): {
  readonly fullId: string;
  readonly slug: string;
  readonly isCapability: boolean;
  readonly declaredIds: readonly string[];
  readonly specPaths: readonly string[];
} {
  const fullId = goal.id;
  const slug = goal.id.startsWith('goal:') ? goal.id.slice('goal:'.length) : goal.id;
  const isCapability = unwrapFact(goal.facts['kind']) === 'capability';
  const declaredSet = new Set<string>();
  for (const m of goal.title.matchAll(DECLARED_ID_RE)) {
    const token = m[1]!;
    if (!isTechnicalStandardToken(token)) declaredSet.add(token);
  }
  if (/^[a-z]{2,8}(?:-[a-z]{2,6})?-\d+[a-z0-9.-]*$/u.test(slug)) {
    const upper = slug.toUpperCase();
    if (!isTechnicalStandardToken(upper)) declaredSet.add(upper);
  }
  const specSet = new Set<string>();
  for (const ref of goal.sources ?? []) {
    const base = ref.split('#')[0] ?? '';
    const locator = goalSourceLocators.get(base);
    if (locator !== undefined) {
      const m = /(openspec\/specs\/[A-Za-z0-9._-]+)/u.exec(locator);
      if (m !== null) specSet.add(m[1]!);
    }
  }
  return {
    fullId,
    slug,
    isCapability,
    declaredIds: [...declaredSet],
    specPaths: [...specSet],
  };
}

function workExplicitlyCitesGoal(
  searchText: string,
  labels: readonly string[],
  tokens: ReturnType<typeof buildGoalExplicitTokens>,
): boolean {
  const fullRe = new RegExp(`(?<![A-Za-z0-9_:/-])${escapeRegExp(tokens.fullId)}(?![A-Za-z0-9_.-])`, 'iu');
  if (fullRe.test(searchText)) return true;

  for (const declared of tokens.declaredIds) {
    const re = new RegExp(`(?<![A-Za-z0-9_-])${escapeRegExp(declared)}(?![A-Za-z0-9_-])`, 'u');
    if (re.test(searchText)) return true;
  }

  for (const specPath of tokens.specPaths) {
    const re = new RegExp(`(?<![A-Za-z0-9_/-])${escapeRegExp(specPath)}(?![A-Za-z0-9_.-])`, 'iu');
    if (re.test(searchText)) return true;
  }

  const slug = tokens.slug;
  if (
    tokens.isCapability &&
    slug.length >= 4 &&
    (slug.includes('-') || slug.includes('_') || labels.some((l) => l.toLowerCase() === slug.toLowerCase()))
  ) {
    const slugRe = new RegExp(`(?<![A-Za-z0-9_-])${escapeRegExp(slug)}(?![A-Za-z0-9_-])`, 'iu');
    if (slugRe.test(searchText)) return true;
  }

  return false;
}

function textMentionsPartPath(text: string, partPath: string): boolean {
  if (partPath === '.' || partPath.length < 2) return false;
  const escaped = escapeRegExp(partPath);
  if (partPath.includes('/')) {
    const re = new RegExp(`(?<![A-Za-z0-9_/-])${escaped}(?![A-Za-z0-9_-]|\\.[A-Za-z0-9_-])`, 'u');
    return re.test(text);
  }
  // For single-segment paths, require at least 3 chars and exact boundary so common short tokens don't false-match.
  if (partPath.length < 3) return false;
  const re = new RegExp(`(?<![A-Za-z0-9_/-])${escaped}(?:/|(?![A-Za-z0-9_-]|\\.[A-Za-z0-9_-]))`, 'u');
  return re.test(text);
}

/**
 * Link Trajectory work items to active Polaris goals (`serves`) and Orrery parts (`touches`).
 * Preserves existing internal `requires` links and replaces any prior `serves`/`touches` links idempotently.
 */
export async function linkTrajectory(projectPath: string, outDir: string): Promise<LinkTrajectoryResult> {
  const loaded = loadValidatedCapture(projectPath, outDir);
  if (!loaded.ok) return loaded;
  const { outReal, capture } = loaded;

  const dataPath = path.join(outReal, 'data', 'trajectory.json');
  const trajRaw = readJsonFromDisk(dataPath);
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

  const goalsSurface = readUsableSibling(outReal, 'polaris', capture.revision);
  const partsSurface = readUsableSibling(outReal, 'orrery', capture.revision);

  const entityIds = new Set(trajectory.entities.map((e) => e.id));
  const preservedRequiresLinks = trajectory.links.filter(
    (link) => link.relation === 'requires' && entityIds.has(link.from) && entityIds.has(link.to),
  );

  const sources: SurfaceSource[] = [...trajectory.sources];
  const fallbackSources = sources
    .filter((s) => s.status === 'read' || s.status === 'partial')
    .map((s) => s.id);
  const sourcesForEntity = (entity: SurfaceEntity): readonly string[] => {
    if (entity.sources !== undefined && entity.sources.length > 0) return entity.sources;
    return fallbackSources.length > 0 ? [fallbackSources[0]!] : [];
  };

  // --- 1. `touches` (work -> part) ---
  const touchesLinks: SurfaceLink[] = [];
  const touchesKeySet = new Set<string>();
  const touchedPartsByWork = new Map<string, string[]>();
  let linkWithheldCount = 0;

  if (partsSurface !== null && partsSurface.entities.length > 0) {
    const partEntries = partsSurface.entities
      .filter((part) => part.id.startsWith('part:'))
      .map((part) => {
        const rawRel = part.id.slice('part:'.length);
        let decodedRel = rawRel;
        try {
          decodedRel = decodeURIComponent(rawRel);
        } catch {
          decodedRel = rawRel;
        }
        return {
          id: part.id,
          title: part.title,
          rawRel,
          relPath: decodedRel,
        };
      });
    const nonRootParts = partEntries
      .filter((p) => p.relPath !== '.')
      .sort((a, b) => b.relPath.length - a.relPath.length || (a.relPath < b.relPath ? -1 : 1));
    const hasRootPart = partEntries.some((p) => p.relPath === '.');

    const matchPartForChangedPath = (changedFile: string): string | null => {
      const clean = changedFile.replace(/^\.\//u, '');
      for (const part of nonRootParts) {
        if (
          clean === part.relPath ||
          clean.startsWith(`${part.relPath}/`) ||
          clean === part.rawRel ||
          clean.startsWith(`${part.rawRel}/`)
        ) {
          return part.id;
        }
      }
      return hasRootPart ? 'part:.' : null;
    };

    // In Git mode, discover observed touches via `git diff-tree --no-commit-id --name-only -r -z --root -m --first-parent <sha>`.
    let gitCommits: readonly GitLogCommit[] = [];
    if (capture.project.kind === 'git' && capture.revision !== null) {
      const logRes = await readGitLog(capture.project.path, capture.revision);
      gitCommits = logRes.commits;
    }

    const diffFilesCache = new Map<string, readonly string[] | null>();
    const changedFilesForCommit = async (sha: string): Promise<readonly string[] | null> => {
      if (diffFilesCache.has(sha)) return diffFilesCache.get(sha)!;
      const exists = await runGit(capture.project.path, ['cat-file', '-e', `${sha}^{commit}`], 10_000);
      if (exists.code !== 0) {
        diffFilesCache.set(sha, null);
        return null;
      }
      const diff = await runGit(
        capture.project.path,
        ['diff-tree', '--no-commit-id', '--name-only', '-r', '-z', '--root', '-m', '--first-parent', sha],
        15_000,
      );
      if (diff.code !== 0) {
        diffFilesCache.set(sha, null);
        return null;
      }
      const files = diff.stdout.split('\0').filter((entry) => entry.length > 0);
      diffFilesCache.set(sha, files);
      return files;
    };

    let emittedGitObservedTouch = false;

    for (const work of trajectory.entities) {
      const state = unwrapFact(work.facts['state']);
      const isClosed = state === 'closed';
      const touchedForThisWork = new Set<string>();

      // Observed touches from commits in Git mode (allowed for open, deferred, and closed work).
      if (capture.project.kind === 'git' && capture.revision !== null) {
        const shas = [...workCommitsFromEntity(work)];
        const parsedNative = parseNativeIdFromWorkId(work.id);
        if (parsedNative !== null) {
          for (const commit of gitCommits) {
            if (subjectMentionsNativeId(commit.subject, parsedNative.tracker, parsedNative.nativeId)) {
              if (!shas.includes(commit.sha)) shas.push(commit.sha);
            }
          }
        }
        for (const sha of shas) {
          const files = await changedFilesForCommit(sha);
          if (files === null) continue;
          for (const file of files) {
            const matchedPartId = matchPartForChangedPath(file);
            if (matchedPartId === null) continue;
            const key = `${work.id}\0${matchedPartId}`;
            if (touchesKeySet.has(key)) continue;
            touchesKeySet.add(key);
            touchedForThisWork.add(matchedPartId);
            emittedGitObservedTouch = true;
            touchesLinks.push({
              from: work.id,
              relation: 'touches',
              to: matchedPartId,
              label: 'observed',
              sources: ['git-log'],
            });
          }
        }
      }

      // Inferred touches ONLY for non-closed items whose title or reason names a recorded part path.
      if (!isClosed) {
        const reasonStr = unwrapFact(work.facts['reason']);
        const searchText = typeof reasonStr === 'string' && reasonStr !== 'unknown'
          ? `${work.title}\n${reasonStr}`
          : work.title;
        const entitySources = sourcesForEntity(work);
        if (entitySources.length > 0) {
          for (const part of nonRootParts) {
            const key = `${work.id}\0${part.id}`;
            if (touchesKeySet.has(key)) continue;
            if (!textMentionsPartPath(searchText, part.relPath) && !textMentionsPartPath(searchText, part.rawRel)) continue;
            const why = `Item "${work.title}" names part path "${part.relPath}".`;
            if (containsSecret(why)) {
              linkWithheldCount += 1;
              continue;
            }
            touchesKeySet.add(key);
            touchedForThisWork.add(part.id);
            touchesLinks.push({
              from: work.id,
              relation: 'touches',
              to: part.id,
              label: 'inferred',
              sources: entitySources,
              why,
            });
          }
        }
      }

      if (touchedForThisWork.size > 0) {
        touchedPartsByWork.set(work.id, [...touchedForThisWork].sort());
      }
    }

    if (emittedGitObservedTouch) {
      const existingIdx = sources.findIndex((s) => s.id === 'git-log');
      const revShort = capture.revision !== null ? capture.revision.slice(0, 12) : 'HEAD';
      if (existingIdx < 0) {
        sources.push({ id: 'git-log', locator: `git log (${revShort})`, status: 'read' });
      } else if (sources[existingIdx]!.status !== 'read') {
        sources[existingIdx] = { id: 'git-log', locator: `git log (${revShort})`, status: 'read' };
      }
    }
  }

  // --- 2. `serves` (work -> active goal) ---
  const servesLinks: SurfaceLink[] = [];
  const servesKeySet = new Set<string>();

  if (goalsSurface !== null) {
    const activeGoals = goalsSurface.entities.filter(isActiveGoal);
    const activeGoalById = new Map<string, SurfaceEntity>(activeGoals.map((g) => [g.id, g]));
    const goalSourceLocators = new Map<string, string>(goalsSurface.sources.map((s) => [s.id, s.locator]));
    const goalExplicit = new Map(activeGoals.map((g) => [g.id, buildGoalExplicitTokens(g, goalSourceLocators)]));
    const goalDistinctiveTokens = new Map(
      activeGoals.map((g) => {
        const slug = g.id.startsWith('goal:') ? g.id.slice('goal:'.length) : g.id;
        return [g.id, tokenizeDistinctive(`${g.title} ${slug}`)];
      }),
    );

    // Map each part -> active goals it realizes (for single-goal inferred bridge).
    const activeGoalsByPart = new Map<string, Set<string>>();
    if (partsSurface !== null) {
      for (const link of partsSurface.links) {
        if (link.relation !== 'realizes') continue;
        if (!activeGoalById.has(link.to)) continue;
        const set = activeGoalsByPart.get(link.from) ?? new Set<string>();
        set.add(link.to);
        activeGoalsByPart.set(link.from, set);
      }
    }

    for (const work of trajectory.entities) {
      const state = unwrapFact(work.facts['state']);
      const isClosed = state === 'closed';
      const entitySources = sourcesForEntity(work);
      if (entitySources.length === 0) continue;

      const reasonStr = unwrapFact(work.facts['reason']);
      const labels = workLabelsFromEntity(work);
      const textParts = [
        work.title,
        typeof reasonStr === 'string' && reasonStr !== 'unknown' ? reasonStr : '',
        labels.join(' '),
      ].filter((part) => part.length > 0);
      const searchText = textParts.join('\n');
      const workTokens = tokenizeDistinctive(searchText);

      // Observed serves (allowed on open, deferred, and closed work).
      for (const goal of activeGoals) {
        const explicit = goalExplicit.get(goal.id)!;
        if (!workExplicitlyCitesGoal(searchText, labels, explicit)) continue;
        const key = `${work.id}\0${goal.id}`;
        if (servesKeySet.has(key)) continue;
        servesKeySet.add(key);
        servesLinks.push({
          from: work.id,
          relation: 'serves',
          to: goal.id,
          label: 'observed',
          sources: entitySources,
        });
      }

      // STRICT INVARIANT: ZERO non-observed links on ANY closed work item.
      if (isClosed) continue;

      // Inferred serves Rule A: >= 2 distinctive shared tokens with active goal title/slug.
      for (const goal of activeGoals) {
        const key = `${work.id}\0${goal.id}`;
        if (servesKeySet.has(key)) continue;
        const goalTokens = goalDistinctiveTokens.get(goal.id)!;
        const shared: string[] = [];
        for (const tok of workTokens) {
          if (goalTokens.has(tok)) shared.push(tok);
        }
        shared.sort();
        if (shared.length >= 2) {
          const why = `Item "${work.title}" shares terms (${shared.slice(0, 4).join(', ')}) with goal "${goal.title}".`;
          if (containsSecret(why)) {
            linkWithheldCount += 1;
            continue;
          }
          servesKeySet.add(key);
          servesLinks.push({
            from: work.id,
            relation: 'serves',
            to: goal.id,
            label: 'inferred',
            sources: entitySources,
            why,
          });
        }
      }

      // Inferred serves Rule B: work touches a part that realizes exactly one active goal.
      for (const partId of touchedPartsByWork.get(work.id) ?? []) {
        const realizedGoals = activeGoalsByPart.get(partId);
        if (realizedGoals === undefined || realizedGoals.size !== 1) continue;
        const soleGoalId = [...realizedGoals][0]!;
        const key = `${work.id}\0${soleGoalId}`;
        if (servesKeySet.has(key)) continue;
        const soleGoal = activeGoalById.get(soleGoalId)!;
        const why = `Item "${work.title}" touches ${partId}, which realizes only goal "${soleGoal.title}".`;
        if (containsSecret(why)) {
          linkWithheldCount += 1;
          continue;
        }
        servesKeySet.add(key);
        servesLinks.push({
          from: work.id,
          relation: 'serves',
          to: soleGoalId,
          label: 'inferred',
          sources: entitySources,
          why,
        });
      }
    }
  }

  // Final defensive check: never allow non-observed links on any closed work item.
  const closedEntityIds = new Set(
    trajectory.entities
      .filter((entity) => unwrapFact(entity.facts['state']) === 'closed')
      .map((entity) => entity.id),
  );
  const allLinks = [...preservedRequiresLinks, ...servesLinks, ...touchesLinks].filter(
    (link) => !(closedEntityIds.has(link.from) && link.label !== 'observed'),
  );
  allLinks.sort((a, b) =>
    a.from !== b.from
      ? a.from < b.from
        ? -1
        : 1
      : a.relation !== b.relation
        ? a.relation < b.relation
          ? -1
          : 1
        : a.to < b.to
          ? -1
          : a.to > b.to
            ? 1
            : 0,
  );

  const unknowns = [...trajectory.unknowns];
  if (linkWithheldCount > 0) {
    if (!sources.some((s) => s.id === 'sec5-screening')) {
      sources.push({
        id: 'sec5-screening',
        locator: 'SEC-5 secret screening',
        status: 'withheld',
        reason: `Withheld ${linkWithheldCount} inferred link rationale(s) matching SEC-5 secret detectors.`,
      });
    }
    const alreadyDisclosed = unknowns.some((u) => u.question === 'What link rationales were withheld during cross-surface linking?');
    if (!alreadyDisclosed) {
      unknowns.push({
        question: 'What link rationales were withheld during cross-surface linking?',
        reason: `${linkWithheldCount} inferred link rationale(s) matched SEC-5 secret detectors and were withheld without emitting secret values.`,
      });
    }
  }

  const updated: SurfaceRecord = {
    ...trajectory,
    sources,
    links: allLinks,
    unknowns,
  };

  const validated = validateSurfaceRecord(updated, 'trajectory');
  if (!validated.ok) {
    return {
      ok: false,
      exitCode: 1,
      error: `linked trajectory.json failed contract validation: ${validated.errors.join('; ')}`,
    };
  }

  writeJsonAtomic(dataPath, validated.value);
  return {
    ok: true,
    outDir: outReal,
    dataPath,
    record: validated.value,
    linkedServes: servesLinks.length,
    linkedTouches: touchesLinks.length,
    preservedRequires: preservedRequiresLinks.length,
  };
}
