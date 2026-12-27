import { compileDetectors, detectSecrets, PWB_SECRET_POLICY, scanActiveContent } from '@syzygy/three-surface-poc-core/screening';
import { compileSafePattern } from '../core/areas.js';
import {
  canonicalizeKeyedEntries,
  compareText,
  HISTORY_SKIPPED_REASONS,
  normalizeWorkStatus,
  parseStrictIsoTimestamp,
  sliceCodeUnitsSafe,
  sortCommitRefsCanonical,
  TRAJECTORY_SCHEMA,
  type AreaRule,
  type BetProposal,
  type CapabilityRule,
  type CoverageSummary,
  type EditorialOverlay,
  type GuidanceEntry,
  type HistorySkippedReason,
  type RecentCommit,
  type SyntheticUsageCall,
  type SyntheticUsageReport,
  type TrajectorySnapshot,
  type WorkDetail,
  type WorkItem,
} from '../core/types.js';
import { buildLowerIdMap, matchSubjectItemIds } from './collect-git.js';
import { computeCanonicalSnapshotDigest } from './digest.js';
import { sanitizeRepoUrl } from './url.js';

const CONTROL_CHAR_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u;
// Linear-time SEC-5 credential detectors (monotonically strengthening prior SECRET_KV_RE & A-546 with strictly additive
// Markdown **key**/backtick, CLI --flag value, and URL authority credential detectors; Claude R3 Med #2 / Claude #4 / F2-F3 / R3-1..R3-2 / Neon R2-F1, R2-F6).
const SECRET_KV_RE = /(?:^|[\s"'({\[:,])(?:Bearer\s+[^\s"']{4,}|(?=[a-z0-9_.-]*(?:password|api[_-]?key|secret|access[_-]?token|private[_-]?key))[a-z0-9_.-]+["']?\s*[:=]\s*["']?[^\s"',}]{4,})/i;
const SECRET_MD_KV_RE = /(?:^|[\s"'({\[:,`*])(?:_{1,3})?(?:Bearer\s+[^\s"'`]{4,}|(?:(?=[a-z0-9_.-]*(?:password|passwd|api[_-]?key|secret|access[_-]?token|private[_-]?key|auth[_-]?token))[a-z0-9_.-]+|token|(?:api|access|private|secret|auth)\s+(?:key|token|password|secret))_{0,3}(?:["'`*]["'`*_]*)?\s*[:=]["'`*_]*\s*["'`]?[^\s"',`}\])]{4,})/i;
const CLI_FLAG_CANDIDATE_RE = /(?:^|[\s"'({\[:,`])--([a-z0-9_-]+)(?=(?:\s+|=)["'`]?([^\s"',`}\])]{4,}))/gi;
const SENSITIVE_FLAG_NAME_RE = /(?:^|[-_])(?:password|passwd|api[-_]?key|access[-_]?token|private[-_]?key|auth[-_]?token|token)$|(?:^|[-_])secret(?:$|[-_])/i;
const SECRET_URL_CRED_RE = /\b[a-z][a-z0-9+.-]{1,15}:\/\/[^\/\s@"'`<>:]{0,128}:[^\/\s@"'`<>]{3,}@[^\s"'`<>]+/i;

function containsSecretFlag(text: string): boolean {
  if (!text.includes('--')) return false;
  CLI_FLAG_CANDIDATE_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CLI_FLAG_CANDIDATE_RE.exec(text)) !== null) {
    const flagName = match[1];
    const value = match[2];
    if (!flagName || !value || !SENSITIVE_FLAG_NAME_RE.test(flagName)) continue;
    // Allow harmless `--token --help` CLI usage prose while preserving A-546 detection for `--password --<val>`, `--secret --<val>`, etc.
    if (flagName.toLowerCase() === 'token' && value.startsWith('--')) continue;
    return true;
  }
  return false;
}
const SAFE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;
const GIT_SHA_RE = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;
const HEX_64_RE = /^[0-9a-f]{64}$/u;
const MAX_PROSE_LEN = 60_000;
export const MAX_SHORT_TEXT_LEN = 500;
const MAX_SHORT_LEN = MAX_SHORT_TEXT_LEN;

export { sliceCodeUnitsSafe };

/** Deterministic label ordering independent of tracker enumeration order (VIS-7, R1-05): admitted strings sorted, withheld nulls last. */
export function sortLabelsCanonical(labels: ReadonlyArray<string | null>): Array<string | null> {
  const admitted = labels.filter((l): l is string => typeof l === 'string').sort(compareText);
  const withheldCount = labels.length - admitted.length;
  return withheldCount > 0 ? [...admitted, ...Array<null>(withheldCount).fill(null)] : admitted;
}

/**
 * Deep canonical JSON serializer for deterministic duplicate-row resolution (R3-02 / S-02).
 * Sorts object keys recursively and canonicalizes explicitly unordered array fields (e.g. labels, assignees, dependencies)
 * while preserving order on all other arrays. Invoked lazily ONLY when duplicate IDs occur.
 */
export function canonicalizeForDuplicateCompare(
  value: unknown,
  unorderedArrayKeys: ReadonlySet<string>,
  parentKey?: string,
): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const mapped = value.map((v) => canonicalizeForDuplicateCompare(v, unorderedArrayKeys));
    if (parentKey !== undefined && unorderedArrayKeys.has(parentKey)) {
      return mapped
        .map((v) => ({ v, k: JSON.stringify(v) }))
        .sort((a, b) => compareText(a.k, b.k))
        .map((x) => x.v);
    }
    return mapped;
  }
  const rec = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(rec).sort(compareText)) {
    const v = rec[k];
    if (v !== undefined) {
      out[k] = canonicalizeForDuplicateCompare(v, unorderedArrayKeys, k);
    }
  }
  return out;
}

export function deepCanonicalKey(value: unknown, unorderedArrayKeys: ReadonlySet<string>): string {
  return JSON.stringify(canonicalizeForDuplicateCompare(value, unorderedArrayKeys));
}

/**
 * Shared single-pass deterministic duplicate-row winner selection (R3-02 / S-02 / S-04).
 * Invoked lazily ONLY when duplicate IDs collide; selects the lexicographically smallest canonical key and tracks disagreement in one traversal.
 */
export function selectCanonicalDuplicateWinner<T>(
  rows: readonly T[],
  unorderedArrayKeys: ReadonlySet<string>,
): { winner: T; conflicting: boolean } {
  if (rows.length === 1) return { winner: rows[0]!, conflicting: false };
  let winner = rows[0]!;
  let winnerKey = deepCanonicalKey(winner, unorderedArrayKeys);
  let conflicting = false;
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]!;
    const key = deepCanonicalKey(row, unorderedArrayKeys);
    if (key !== winnerKey) {
      conflicting = true;
      if (compareText(key, winnerKey) < 0) {
        winner = row;
        winnerKey = key;
      }
    }
  }
  return { winner, conflicting };
}

export interface Screener {
  /** Screen short single-line fields (titles, actors, labels, commit subjects). Returns undefined if empty, null if withheld. */
  short(value: unknown): string | null | undefined;
  /** Screen longer prose fields (description, notes, design, comments, closure reason). Returns undefined if empty, null if withheld. */
  prose(value: unknown): string | null | undefined;
  /** Screen a title and preserve observed vs missing vs withheld. */
  title(value: unknown): { name: string; withheld: boolean; missing: boolean };
  /** Screen an identifier fail-closed against safe grammar + SEC-5 detectors. Returns string or null if rejected/withheld. */
  id(value: unknown): string | null;
  counts: { withheldFields: number; withheldTitles: number };
}

/**
 * SEC-5 fail-closed screener wrapping @syzygy/three-surface-poc-core/screening.
 * Any detector error, active content match, secret match, or control/surrogate character withholds the field.
 */
export function createScreener(): Screener {
  const detector = compileDetectors(PWB_SECRET_POLICY);
  const counts = { withheldFields: 0, withheldTitles: 0 };

  const check = (value: unknown, maxLen: number, singleLine: boolean, countAsField = true): string | null | undefined => {
    if (value === null || value === undefined || value === '') return undefined;
    if (typeof value !== 'string') {
      if (countAsField) counts.withheldFields++;
      return null;
    }
    if (value.length > maxLen || CONTROL_CHAR_RE.test(value)) {
      if (countAsField) counts.withheldFields++;
      return null;
    }
    try {
      const normalized = singleLine
        ? value.replace(/[\r\n\t]+/g, ' ').replace(/\s+/gu, ' ').trim()
        : value.replace(/\r\n?/g, '\n').replace(/\t/g, '  ').trim();
      if (!normalized) return undefined;
      // Enforce maxLen on normalized text too (tab -> 2-space expansion can cross maxLen), guaranteeing admission idempotence (R4-12).
      if (normalized.length > maxLen) {
        if (countAsField) counts.withheldFields++;
        return null;
      }
      const flattened = singleLine ? normalized : normalized.replace(/\s+/gu, ' ');
      const variants: string[] = [normalized];
      if (value !== normalized) variants.push(value);
      if (flattened !== normalized && flattened !== value) variants.push(flattened);
      for (const variant of variants) {
        if (detectSecrets(detector, variant) !== undefined) {
          if (countAsField) counts.withheldFields++;
          return null;
        }
        if (scanActiveContent(variant).length > 0) {
          if (countAsField) counts.withheldFields++;
          return null;
        }
        if (
          SECRET_KV_RE.test(variant) ||
          SECRET_MD_KV_RE.test(variant) ||
          containsSecretFlag(variant) ||
          SECRET_URL_CRED_RE.test(variant)
        ) {
          if (countAsField) counts.withheldFields++;
          return null;
        }
      }
      return normalized;
    } catch {
      if (countAsField) counts.withheldFields++;
      return null;
    }
  };

  return {
    short: (value) => check(value, MAX_SHORT_LEN, true, true),
    prose: (value) => check(value, MAX_PROSE_LEN, false, true),
    title: (value) => {
      const res = check(value, MAX_SHORT_LEN, true, false);
      if (res === null) {
        counts.withheldTitles++;
        return { name: 'Title withheld', withheld: true, missing: false };
      }
      if (res === undefined) {
        return { name: 'Untitled', withheld: false, missing: true };
      }
      return { name: res, withheld: false, missing: false };
    },
    id: (value) => {
      if (typeof value !== 'string' || !SAFE_ID_RE.test(value)) {
        counts.withheldFields++;
        return null;
      }
      const res = check(value, 128, true, true);
      return typeof res === 'string' && res === value ? res : null;
    },
    counts,
  };
}

/** Screen diagnostic text before writing to stderr/stdout so raw error messages never leak secrets (SEC-5). */
export function sanitizeDiagnostic(raw: unknown, screener: Screener = createScreener()): string {
  const text = raw instanceof Error ? raw.message : String(raw ?? 'error');
  const firstLine = sliceCodeUnitsSafe(text.split(/\r?\n/, 1)[0] ?? 'error', 300);
  const screened = screener.short(firstLine);
  return typeof screened === 'string' && screened.length > 0 ? screened : 'Operation failed (detail withheld by SEC-5 screening)';
}

function screenRequiredText(value: unknown, screener: Screener, fallback: string, isShort = true): string {
  const screened = isShort ? screener.short(value) : screener.prose(value);
  if (screened === null) return fallback;
  return screened ?? '';
}

/**
 * Screen every outward-facing string in an EditorialOverlay fail-closed (SEC-5).
 * Ensures withheld values never bypass screening via projectName, bets, guidance, capability, or syntheticUsage.
 * Emits a non-secret warning via `options.onWarning` whenever an area or capability regex is dropped by `compileSafePattern`.
 */
export function screenOverlay(
  raw: EditorialOverlay,
  screener: Screener = createScreener(),
  options?: { onWarning?: (message: string) => void },
): EditorialOverlay {
  const out: EditorialOverlay = {};

  if (raw.projectName !== undefined) {
    const screened = screener.short(raw.projectName);
    out.projectName = screened === null ? 'Project (name withheld)' : screened;
  }

  if (Array.isArray(raw.areas)) {
    const areas: AreaRule[] = [];
    for (const rule of raw.areas) {
      if (!rule || typeof rule !== 'object' || Array.isArray(rule)) continue;
      const name = screenRequiredText(rule.name, screener, 'Area (name withheld)', true);
      if (!name) continue;
      const epics = Array.isArray(rule.epics)
        ? rule.epics.map((e) => screener.id(e)).filter((e): e is string => e !== null)
        : undefined;
      const labels = Array.isArray(rule.labels)
        ? rule.labels.map((l) => screener.short(l)).filter((l): l is string => typeof l === 'string' && l.length > 0)
        : undefined;
      const screenedPattern = rule.pattern !== undefined ? screener.short(rule.pattern) : undefined;
      let safePattern: string | undefined;
      if (typeof screenedPattern === 'string' && screenedPattern.length > 0) {
        if (compileSafePattern(screenedPattern)) {
          safePattern = screenedPattern;
        } else {
          options?.onWarning?.('Overlay area rule pattern rejected by safe-regex guard and ignored.');
        }
      }
      areas.push({
        name,
        ...(epics && epics.length > 0 ? { epics } : {}),
        ...(labels && labels.length > 0 ? { labels } : {}),
        ...(safePattern ? { pattern: safePattern } : {}),
      });
    }
    if (areas.length > 0) out.areas = areas;
  }

  if (Array.isArray(raw.bets)) {
    const bets: Omit<BetProposal, 'origin'>[] = [];
    for (const b of raw.bets) {
      if (!b || typeof b !== 'object' || Array.isArray(b)) continue;
      const focus = screener.id(b.focus);
      if (!focus) continue;
      const cleanIds = (arr: unknown): string[] =>
        Array.isArray(arr) ? [...new Set(arr.map((x) => screener.id(x)).filter((x): x is string => x !== null))] : [];
      const epic = b.epic !== undefined ? screener.id(b.epic) : null;
      bets.push({
        title: screenRequiredText(b.title, screener, 'Title withheld', true),
        why: screenRequiredText(b.why, screener, 'Withheld by screening', false),
        goal: screenRequiredText(b.goal, screener, 'Goal withheld by screening', true),
        ...(epic ? { epic } : {}),
        ...(typeof b.area === 'number' && Number.isInteger(b.area) && b.area >= 0 ? { area: b.area } : {}),
        was: cleanIds(b.was),
        next: cleanIds(b.next),
        risk: cleanIds(b.risk),
        focus,
        test: screenRequiredText(b.test, screener, 'Withheld by screening', false),
        cost: screenRequiredText(b.cost, screener, 'Withheld by screening', false),
      });
    }
    if (bets.length > 0) out.bets = bets;
  }

  if (raw.guidance && typeof raw.guidance === 'object' && !Array.isArray(raw.guidance)) {
    const guidanceEntries: Array<[string, GuidanceEntry]> = [];
    for (const [key, entry] of Object.entries(raw.guidance)) {
      const cleanKey = screener.id(key);
      if (!cleanKey || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      guidanceEntries.push([
        cleanKey,
        {
          title: screenRequiredText(entry.title, screener, 'Title withheld', true),
          ask: screenRequiredText(entry.ask, screener, 'Withheld by screening', false),
          after: screenRequiredText(entry.after, screener, 'Withheld by screening', false),
        },
      ]);
    }
    guidanceEntries.sort((a, b) => compareText(a[0], b[0]));
    if (guidanceEntries.length > 0) out.guidance = Object.fromEntries(guidanceEntries);
  }

  if (raw.capability && typeof raw.capability === 'object' && !Array.isArray(raw.capability)) {
    const pattern = screener.short(raw.capability.pattern);
    if (typeof pattern === 'string' && pattern.length > 0) {
      if (compileSafePattern(pattern)) {
        const capEntries: Array<{ rawKey: string; normKey: string; value: string }> = [];
        if (raw.capability.names && typeof raw.capability.names === 'object' && !Array.isArray(raw.capability.names)) {
          for (const [k, v] of Object.entries(raw.capability.names)) {
            const ck = screener.short(k);
            const cv = screener.short(v);
            if (typeof ck === 'string' && ck.length > 0) {
              capEntries.push({
                rawKey: ck,
                normKey: ck.toUpperCase(),
                value: cv === null ? 'Withheld by screening' : (cv ?? ''),
              });
            }
          }
        }
        const { map: names, collisionCount } = canonicalizeKeyedEntries(capEntries);
        if (collisionCount > 0) {
          options?.onWarning?.(
            `Overlay capability.names contained ${collisionCount} conflicting case-equivalent key(s); retained deterministic lexicographically first entry.`,
          );
        }
        const cap: CapabilityRule = { pattern, names };
        out.capability = cap;
      } else {
        options?.onWarning?.('Overlay capability pattern rejected by safe-regex guard and ignored.');
      }
    }
  }

  if (raw.syntheticUsage && typeof raw.syntheticUsage === 'object' && !Array.isArray(raw.syntheticUsage)) {
    const u = raw.syntheticUsage;
    const rateEntries: Array<{ rawKey: string; normKey: string; value: [number, number, number, number] }> = [];
    if (u.rates && typeof u.rates === 'object' && !Array.isArray(u.rates)) {
      for (const [model, tuple] of Object.entries(u.rates)) {
        const cm = screener.short(model);
        if (
          typeof cm === 'string' &&
          cm.length > 0 &&
          Array.isArray(tuple) &&
          tuple.length === 4 &&
          tuple.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)
        ) {
          rateEntries.push({
            rawKey: model,
            normKey: cm,
            value: [tuple[0]!, tuple[1]!, tuple[2]!, tuple[3]!],
          });
        }
      }
    }
    // Canonicalize whitespace/normalized key collisions deterministically independent of JSON property order (VIS-7 / ASR-04 / Neon F-4).
    const { map: rates, collisionCount: rateCollisions } = canonicalizeKeyedEntries(rateEntries);
    if (rateCollisions > 0) {
      options?.onWarning?.(
        `Overlay syntheticUsage.rates contained ${rateCollisions} conflicting normalized model key(s); retained deterministic lexicographically first entry.`,
      );
    }
    const events: SyntheticUsageCall[] = [];
    if (Array.isArray(u.events)) {
      for (const ev of u.events) {
        if (!ev || typeof ev !== 'object' || Array.isArray(ev)) continue;
        if (ev.kind !== 'model' && ev.kind !== 'tool') continue;
        const cleanNum = (n: unknown): number | undefined =>
          typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined;
        const model = ev.model !== undefined ? screener.short(ev.model) : undefined;
        const tool = ev.tool !== undefined ? screener.short(ev.tool) : undefined;
        const outcome = ev.outcome !== undefined ? screener.short(ev.outcome) : undefined;
        events.push({
          kind: ev.kind,
          ...(typeof model === 'string' ? { model } : {}),
          ...(cleanNum(ev.input) !== undefined ? { input: cleanNum(ev.input) } : {}),
          ...(cleanNum(ev.output) !== undefined ? { output: cleanNum(ev.output) } : {}),
          ...(cleanNum(ev.cacheRead) !== undefined ? { cacheRead: cleanNum(ev.cacheRead) } : {}),
          ...(cleanNum(ev.cacheWrite) !== undefined ? { cacheWrite: cleanNum(ev.cacheWrite) } : {}),
          // Preserve explicit `null` when tool name is SEC-5 withheld so UI renders "Withheld by screening" rather than "undefined" (Neon F-5).
          ...(tool === null || typeof tool === 'string' ? { tool } : {}),
          ...(typeof outcome === 'string' ? { outcome } : {}),
        });
      }
    }
    const usage: SyntheticUsageReport = {
      label: screenRequiredText(u.label, screener, 'Synthetic usage (label withheld)', true) || 'Synthetic usage',
      note: screenRequiredText(u.note, screener, 'Withheld by screening', false),
      rates,
      events,
    };
    out.syntheticUsage = usage;
  }

  return out;
}

/**
 * Rebuild an imported TrajectorySnapshot strictly from allowlisted, SEC-5-screened fields (ZERO object spreads).
 * Rejects snapshots with inadmissible IDs or invalid revision identifiers, strips unknown properties,
 * and withholds any unscreened text fail-closed (R3-04 / Neon #1 / Claude #2).
 */
export function screenImportedSnapshot(snapshot: TrajectorySnapshot, screener: Screener = createScreener()): TrajectorySnapshot {
  const beforeFields = screener.counts.withheldFields;
  const beforeTitles = screener.counts.withheldTitles;

  const projectId = typeof snapshot.project.id === 'string' && HEX_64_RE.test(snapshot.project.id)
    ? snapshot.project.id
    : undefined;
  const screenedProjName = screener.short(snapshot.project.name);
  const projectName = typeof screenedProjName === 'string' && screenedProjName.length > 0
    ? screenedProjName
    : 'Project (name withheld)';
  let repoUrl: string | undefined;
  if (snapshot.project.repoUrl) {
    const cleaned = sanitizeRepoUrl(snapshot.project.repoUrl);
    const screenedUrl = cleaned ? screener.short(cleaned) : null;
    repoUrl = typeof screenedUrl === 'string' ? screenedUrl : undefined;
  }
  const screenedTracker = screener.short(snapshot.project.tracker);
  const tracker = typeof screenedTracker === 'string' && screenedTracker.length > 0 ? screenedTracker : 'unknown';

  const sha = typeof snapshot.sha === 'string' && GIT_SHA_RE.test(snapshot.sha) ? snapshot.sha : '';
  const at = parseStrictIsoTimestamp(snapshot.at);
  if (!at) throw new Error('Imported snapshot has invalid capture timestamp');
  const previous = parseStrictIsoTimestamp(snapshot.previous);
  const priorHead = typeof snapshot.priorHead === 'string' && GIT_SHA_RE.test(snapshot.priorHead)
    ? snapshot.priorHead
    : undefined;
  const priorUnfinishedCount =
    typeof snapshot.priorUnfinishedCount === 'number' &&
    Number.isInteger(snapshot.priorUnfinishedCount) &&
    snapshot.priorUnfinishedCount >= 0
      ? snapshot.priorUnfinishedCount
      : undefined;
  const priorUnfinishedBasis: 'confirmed-live-v2' | undefined =
    snapshot.priorUnfinishedBasis === 'confirmed-live-v2' ? 'confirmed-live-v2' : undefined;

  const areas = snapshot.areas.map((a) => {
    const s = screener.short(a);
    return typeof s === 'string' && s.length > 0 ? s : 'Area (name withheld)';
  });
  const areaSource: 'overlay' | 'auto-derived' = snapshot.areaSource === 'overlay' ? 'overlay' : 'auto-derived';

  let recentCommits: RecentCommit[] | undefined;
  if (Array.isArray(snapshot.recentCommits)) {
    recentCommits = [];
    for (const c of snapshot.recentCommits) {
      if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
      if (typeof c.sha !== 'string' || !GIT_SHA_RE.test(c.sha)) continue;
      const t = parseStrictIsoTimestamp(c.time);
      if (!t) continue;
      recentCommits.push({
        sha: c.sha,
        time: t,
        subject: c.subject === null ? null : screener.short(c.subject),
      });
    }
  }

  const items: WorkItem[] = [];
  const details: Record<string, WorkDetail> = {};
  const rawRefsById = new Map<string, string[]>();
  let sumItemUnresolved = 0;
  const screenText = (val: unknown, prose: boolean): string | null | undefined => {
    if (val === null) return null;
    if (val === undefined) return undefined;
    return prose ? screener.prose(val) : screener.short(val);
  };

  for (const item of snapshot.items) {
    const cleanId = screener.id(item.id);
    if (!cleanId) {
      throw new Error('Imported snapshot contains a work item ID that fails SEC-5 screening');
    }
    let name: string;
    let titleWithheld = Boolean(item.titleWithheld);
    let titleMissing = false;
    if (titleWithheld) {
      name = 'Title withheld';
    } else {
      const t = screener.title(item.name);
      if (t.withheld) {
        name = 'Title withheld';
        titleWithheld = true;
      } else if (t.missing || item.titleMissing) {
        name = 'Untitled';
        titleMissing = true;
      } else {
        name = t.name;
      }
    }
    const screenedKind = screener.short(item.kind);
    const kind = typeof screenedKind === 'string' && screenedKind.length > 0 ? screenedKind : 'unknown';
    const screenedNative = item.nativeKind !== undefined ? screener.short(item.nativeKind) : undefined;
    const screenedStatus = screener.short(item.status);
    const status = normalizeWorkStatus(screenedStatus);
    const screenedTrackerState = screenText(item.trackerState, false);
    const trackerState =
      screenedTrackerState !== undefined
        ? screenedTrackerState
        : typeof screenedStatus === 'string' && screenedStatus.length > 0 && status === 'unknown' && screenedStatus.toLowerCase() !== 'unknown'
          ? screenedStatus
          : undefined;
    const screenedUri = screener.short(item.uri);
    const uri = typeof screenedUri === 'string' && screenedUri.length > 0
      ? screenedUri
      : `urn:trajectory:item/${encodeURIComponent(cleanId)}`;
    const screenedOld = item.old !== undefined ? screener.short(item.old) : undefined;
    // Normalize imported `item.old` consistently with `item.status` so uppercase 'CLOSED' or unknown prior states never skew deltas (Neon F-6 / ASR-03).
    const normalizedOld = typeof screenedOld === 'string' && screenedOld.length > 0 ? normalizeWorkStatus(screenedOld) : undefined;
    const screenedItemTracker = item.tracker !== undefined ? screener.short(item.tracker) : undefined;
    const created = item.created === null ? null : (parseStrictIsoTimestamp(item.created) ?? null);
    const updated = parseStrictIsoTimestamp(item.updated);
    const closed = status === 'closed' ? parseStrictIsoTimestamp(item.closed) : undefined;
    const defer = parseStrictIsoTimestamp(item.defer);
    const due = parseStrictIsoTimestamp(item.due);
    const parent = item.parent !== undefined ? screener.id(item.parent) : null;
    const requires = [
      ...new Set(
        item.requires
          .map((r) => screener.id(r))
          .filter((r): r is string => r !== null && r !== cleanId),
      ),
    ].sort(compareText);
    rawRefsById.set(cleanId, item.refs);
    const itemUnres =
      typeof item.unresolvedRequires === 'number' && Number.isInteger(item.unresolvedRequires) && item.unresolvedRequires > 0
        ? item.unresolvedRequires
        : 0;
    sumItemUnresolved += itemUnres;

    items.push({
      id: cleanId,
      uri,
      name,
      ...(titleWithheld ? { titleWithheld: true } : {}),
      ...(!titleWithheld && titleMissing ? { titleMissing: true } : {}),
      kind,
      ...(item.kindInferred === true ? { kindInferred: true } : {}),
      ...(typeof screenedNative === 'string' && screenedNative.length > 0 ? { nativeKind: screenedNative } : {}),
      status,
      ...(item.statusInferred === true ? { statusInferred: true } : {}),
      ...(trackerState !== undefined ? { trackerState } : {}),
      priority: item.priority,
      ...(item.priorityInferred === true ? { priorityInferred: true } : {}),
      created,
      ...(updated ? { updated } : {}),
      ...(closed ? { closed } : {}),
      ...(defer ? { defer } : {}),
      ...(due ? { due } : {}),
      ready: item.ready,
      ...(parent ? { parent } : {}),
      requires,
      ...(typeof item.unresolvedRequires === 'number' && Number.isInteger(item.unresolvedRequires) && item.unresolvedRequires > 0
        ? { unresolvedRequires: item.unresolvedRequires }
        : {}),
      area: item.area,
      refs: [],
      ...(normalizedOld ? { old: normalizedOld } : {}),
      ...(typeof screenedItemTracker === 'string' && screenedItemTracker.length > 0 ? { tracker: screenedItemTracker } : {}),
    });

    const det = snapshot.details[item.id]!;
    const started = parseStrictIsoTimestamp(det.started);
    details[cleanId] = {
      ...(det.description !== undefined ? { description: screenText(det.description, true) } : {}),
      ...(det.acceptance_criteria !== undefined ? { acceptance_criteria: screenText(det.acceptance_criteria, true) } : {}),
      ...(det.design !== undefined ? { design: screenText(det.design, true) } : {}),
      ...(det.notes !== undefined ? { notes: screenText(det.notes, true) } : {}),
      ...(det.close_reason !== undefined ? { close_reason: screenText(det.close_reason, true) } : {}),
      ...(det.assignee !== undefined ? { assignee: screenText(det.assignee, false) } : {}),
      ...(Array.isArray(det.assignees)
        ? {
            assignees: sortLabelsCanonical(
              det.assignees
                .map((a) => (a === null ? null : screener.short(a)))
                .filter((a): a is string | null => a !== undefined),
            ),
          }
        : {}),
      ...(det.created_by !== undefined ? { created_by: screenText(det.created_by, false) } : {}),
      ...(started ? { started } : {}),
      labels: sortLabelsCanonical(
        det.labels
          .map((l) => (l === null ? null : screener.short(l)))
          .filter((l): l is string | null => l !== undefined),
      ),
      comments: det.comments.map((c) => ({
        ...(c.actor !== undefined ? { actor: screenText(c.actor, false) } : {}),
        time: c.time === null ? null : (parseStrictIsoTimestamp(c.time) ?? null),
        ...(c.text !== undefined ? { text: screenText(c.text, true) } : {}),
      })),
      events: det.events.map((e) => {
        const st = screener.short(e.type);
        const fields = Array.isArray(e.fields)
          ? e.fields
              .map((f) => screener.short(f))
              .filter((f): f is string => typeof f === 'string' && f.length > 0)
          : undefined;
        const related = typeof e.related === 'string' ? screener.id(e.related) : null;
        return {
          type: st === null ? 'withheld' : (st ?? 'unknown'),
          time: e.time === null ? null : (parseStrictIsoTimestamp(e.time) ?? null),
          ...(e.actor !== undefined ? { actor: screenText(e.actor, false) } : {}),
          ...(fields && fields.length > 0 ? { fields } : {}),
          ...(e.from !== undefined ? { from: screenText(e.from, false) } : {}),
          ...(e.to !== undefined ? { to: screenText(e.to, false) } : {}),
          ...(related ? { related } : {}),
        };
      }),
    };
  }
  items.sort((a, b) => compareText(a.id, b.id));

  // Screen gitrefs and enforce the collector's exact subject-to-item association rule (R4-07 / R5-07):
  // - Withheld subjects drop their associations and are counted in withheldCommitSubjects.
  // - Blank/missing or unrelated subjects drop cleanly without inflating withheldCommitSubjects.
  // - Deduplicate item.refs and prune any orphaned gitrefs not referenced by an admitted item.
  const admittedItemIds = new Set(items.map((i) => i.id));
  const lowerToId = buildLowerIdMap(admittedItemIds);
  const matchHashNumbers =
    tracker === 'github' ||
    (tracker === 'fixture' && items.some((i) => /^(?:gh|pr)-[1-9][0-9]*$/.test(i.id)));

  const candidateGitrefs: TrajectorySnapshot['gitrefs'] = {};
  const matchedIdsBySha = new Map<string, Set<string>>();
  const newlyWithheldRefShas = new Set<string>();
  for (const [refSha, ref] of Object.entries(snapshot.gitrefs)) {
    if (!GIT_SHA_RE.test(refSha) || !ref || typeof ref !== 'object' || Array.isArray(ref)) continue;
    const refTime = parseStrictIsoTimestamp(ref.time);
    if (!refTime) continue;
    if (ref.subject === null) {
      newlyWithheldRefShas.add(refSha);
      continue;
    }
    const screenedSub = screener.short(ref.subject);
    if (screenedSub === null) {
      newlyWithheldRefShas.add(refSha);
      continue;
    }
    if (typeof screenedSub !== 'string' || !screenedSub) continue;
    const matched = matchSubjectItemIds(screenedSub, admittedItemIds, lowerToId, matchHashNumbers);
    if (matched.size === 0) continue;
    candidateGitrefs[refSha] = {
      time: refTime,
      subject: screenedSub,
      ...(typeof ref.inRevision === 'boolean' ? { inRevision: ref.inRevision } : {}),
    };
    matchedIdsBySha.set(refSha, matched);
  }

  const gitrefs: TrajectorySnapshot['gitrefs'] = {};
  const withheldReferencedShas = new Set<string>();
  for (const item of items) {
    const rawRefs = rawRefsById.get(item.id) ?? [];
    const seen = new Set<string>();
    const keptRefs: string[] = [];
    for (const r of rawRefs) {
      if (typeof r !== 'string' || seen.has(r)) continue;
      seen.add(r);
      if (newlyWithheldRefShas.has(r)) {
        withheldReferencedShas.add(r);
        continue;
      }
      const matched = matchedIdsBySha.get(r);
      if (matched && matched.has(item.id) && Object.hasOwn(candidateGitrefs, r)) {
        keptRefs.push(r);
        if (!Object.hasOwn(gitrefs, r)) {
          gitrefs[r] = candidateGitrefs[r]!;
        }
      }
    }
    item.refs = sortCommitRefsCanonical(keptRefs, candidateGitrefs);
  }

  const projectObj: TrajectorySnapshot['project'] = {
    ...(projectId ? { id: projectId } : {}),
    name: projectName,
    ...(repoUrl ? { repoUrl } : {}),
    tracker,
  };
  const sortedDetails = Object.fromEntries(items.map((item) => [item.id, details[item.id]!]));
  // Recompute canonical digest over admitted content so mutated/re-screened imports never keep stale digests (R5-08).
  const digest = computeCanonicalSnapshotDigest({
    project: projectObj,
    sha,
    areas,
    items,
    details: sortedDetails,
    gitrefs,
    recentCommits,
  });

  const c = snapshot.coverage;
  const trackerReason = c.trackerReason !== undefined
    ? screenRequiredText(c.trackerReason, screener, 'Tracker reason withheld by screening.', true) || undefined
    : undefined;
  const gitReason = c.gitReason !== undefined
    ? screenRequiredText(c.gitReason, screener, 'Git reason withheld by screening.', true) || undefined
    : undefined;

  const addedFields = screener.counts.withheldFields - beforeFields;
  const addedTitles = screener.counts.withheldTitles - beforeTitles;
  const priorWithheldCommits =
    typeof c.withheldCommitSubjects === 'number' && Number.isInteger(c.withheldCommitSubjects) && c.withheldCommitSubjects > 0
      ? c.withheldCommitSubjects
      : 0;
  const totalWithheldCommits = priorWithheldCommits + withheldReferencedShas.size;
  const gitStatus = withheldReferencedShas.size > 0 && c.gitStatus === 'read' ? 'partial' : c.gitStatus;
  const effectiveGitReason = withheldReferencedShas.size > 0
    ? [
        gitReason,
        `${withheldReferencedShas.size} imported commit reference(s) removed because their subject failed content screening.`,
      ].filter(Boolean).join(' ')
    : gitReason;
  const historyCollected = c.historyCollected === true;
  const historySkippedReason: HistorySkippedReason | undefined =
    !historyCollected && typeof c.historySkippedReason === 'string' && HISTORY_SKIPPED_REASONS.has(c.historySkippedReason)
      ? c.historySkippedReason
      : undefined;

  const coverage: CoverageSummary = {
    trackerStatus: c.trackerStatus,
    ...(trackerReason ? { trackerReason } : {}),
    populationComplete: c.populationComplete,
    dependenciesCollected: c.dependenciesCollected,
    gitStatus,
    ...(effectiveGitReason ? { gitReason: effectiveGitReason } : {}),
    totalCommitsScanned: c.totalCommitsScanned,
    commitsMatchingItems: Object.keys(gitrefs).length,
    itemsWithCommits: items.filter((t) => t.refs.length > 0).length,
    ...(totalWithheldCommits > 0 ? { withheldCommitSubjects: totalWithheldCommits } : {}),
    totalItems: items.length,
    withheldFields: c.withheldFields + addedFields,
    withheldTitles: c.withheldTitles + addedTitles,
    unresolvedRequiresCount: sumItemUnresolved,
    historyCollected,
    ...(historySkippedReason ? { historySkippedReason } : {}),
  };

  return {
    schema: TRAJECTORY_SCHEMA,
    project: projectObj,
    sha,
    at,
    ...(previous ? { previous } : {}),
    ...(priorHead ? { priorHead } : {}),
    ...(priorUnfinishedCount !== undefined ? { priorUnfinishedCount } : {}),
    ...(priorUnfinishedBasis ? { priorUnfinishedBasis } : {}),
    digest,
    areas,
    areaSource,
    items,
    details: sortedDetails,
    gitrefs,
    ...(recentCommits ? { recentCommits } : {}),
    coverage,
  };
}
