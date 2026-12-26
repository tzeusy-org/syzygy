import { compileDetectors, detectSecrets, PWB_SECRET_POLICY, scanActiveContent } from '@syzygy/three-surface-poc-core/screening';
import type {
  AreaRule,
  BetProposal,
  CapabilityRule,
  EditorialOverlay,
  GuidanceEntry,
  SyntheticUsageCall,
  SyntheticUsageReport,
  TrajectorySnapshot,
  WorkDetail,
  WorkItem,
} from '../core/types.js';
import { sanitizeRepoUrl } from './paths.js';

const CONTROL_CHAR_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u;
const SECRET_KV_RE = /(?:^|[\s"'({\[:,])(?:Bearer\s+[^\s"']{4,}|[a-z0-9_.-]*(?:password|api[_-]?key|secret|access[_-]?token|private[_-]?key)["']?\s*[:=]\s*["']?[^\s"',}]{4,})/i;
const SAFE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;
const MAX_PROSE_LEN = 60_000;
const MAX_SHORT_LEN = 500;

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
        if (SECRET_KV_RE.test(variant)) {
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
  const firstLine = text.split(/\r?\n/, 1)[0]?.slice(0, 300) ?? 'error';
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
 */
export function screenOverlay(raw: EditorialOverlay, screener: Screener = createScreener()): EditorialOverlay {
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
      areas.push({
        name,
        ...(epics && epics.length > 0 ? { epics } : {}),
        ...(labels && labels.length > 0 ? { labels } : {}),
        ...(typeof screenedPattern === 'string' && screenedPattern.length > 0 ? { pattern: screenedPattern } : {}),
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
        Array.isArray(arr) ? arr.map((x) => screener.id(x)).filter((x): x is string => x !== null) : [];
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
    const guidance: Record<string, GuidanceEntry> = {};
    for (const [key, entry] of Object.entries(raw.guidance)) {
      const cleanKey = screener.id(key);
      if (!cleanKey || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      guidance[cleanKey] = {
        title: screenRequiredText(entry.title, screener, 'Title withheld', true),
        ask: screenRequiredText(entry.ask, screener, 'Withheld by screening', false),
        after: screenRequiredText(entry.after, screener, 'Withheld by screening', false),
      };
    }
    if (Object.keys(guidance).length > 0) out.guidance = guidance;
  }

  if (raw.capability && typeof raw.capability === 'object' && !Array.isArray(raw.capability)) {
    const pattern = screener.short(raw.capability.pattern);
    if (typeof pattern === 'string' && pattern.length > 0) {
      const names: Record<string, string> = {};
      if (raw.capability.names && typeof raw.capability.names === 'object' && !Array.isArray(raw.capability.names)) {
        for (const [k, v] of Object.entries(raw.capability.names)) {
          const ck = screener.short(k);
          const cv = screener.short(v);
          if (typeof ck === 'string' && ck.length > 0) {
            names[ck] = cv === null ? 'Withheld by screening' : (cv ?? '');
          }
        }
      }
      const cap: CapabilityRule = { pattern, names };
      out.capability = cap;
    }
  }

  if (raw.syntheticUsage && typeof raw.syntheticUsage === 'object' && !Array.isArray(raw.syntheticUsage)) {
    const u = raw.syntheticUsage;
    const rates: Record<string, [number, number, number, number]> = {};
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
          rates[cm] = [tuple[0]!, tuple[1]!, tuple[2]!, tuple[3]!];
        }
      }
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
          ...(typeof tool === 'string' ? { tool } : {}),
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
 * Re-screen every outward-facing string of an imported TrajectorySnapshot fail-closed (SEC-5).
 * Rejects snapshots containing inadmissible work item IDs, and withholds any unscreened text.
 */
export function screenImportedSnapshot(snapshot: TrajectorySnapshot, screener: Screener = createScreener()): TrajectorySnapshot {
  const beforeFields = screener.counts.withheldFields;
  const beforeTitles = screener.counts.withheldTitles;

  const screenedProjName = screener.short(snapshot.project.name);
  const projectName = typeof screenedProjName === 'string' && screenedProjName.length > 0 ? screenedProjName : 'Project (name withheld)';
  let repoUrl: string | undefined;
  if (snapshot.project.repoUrl) {
    const cleaned = sanitizeRepoUrl(snapshot.project.repoUrl);
    const screenedUrl = cleaned ? screener.short(cleaned) : null;
    repoUrl = typeof screenedUrl === 'string' ? screenedUrl : undefined;
  }
  const screenedTracker = screener.short(snapshot.project.tracker);
  const tracker = typeof screenedTracker === 'string' && screenedTracker.length > 0 ? screenedTracker : 'unknown';

  const areas = snapshot.areas.map((a) => {
    const s = screener.short(a);
    return typeof s === 'string' && s.length > 0 ? s : 'Area (name withheld)';
  });

  const items: WorkItem[] = [];
  const details: Record<string, WorkDetail> = {};

  for (const item of snapshot.items) {
    const cleanId = screener.id(item.id);
    if (!cleanId) {
      throw new Error('Imported snapshot contains a work item ID that fails SEC-5 screening');
    }
    let name = item.name;
    let titleWithheld = Boolean(item.titleWithheld);
    let titleMissing = Boolean(item.titleMissing);
    if (titleWithheld) {
      name = 'Title withheld';
    } else {
      const t = screener.title(item.name);
      if (t.withheld) {
        name = 'Title withheld';
        titleWithheld = true;
        titleMissing = false;
      } else if (t.missing) {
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
    const status = typeof screenedStatus === 'string' && screenedStatus.length > 0 ? screenedStatus : 'unknown';
    const trackerState = item.trackerState === null ? null : screener.short(item.trackerState);
    const screenedUri = screener.short(item.uri);
    const uri = typeof screenedUri === 'string' && screenedUri.length > 0 ? screenedUri : `urn:trajectory:item/${encodeURIComponent(cleanId)}`;

    items.push({
      ...item,
      id: cleanId,
      uri,
      name,
      ...(titleWithheld ? { titleWithheld: true } : {}),
      ...(titleMissing ? { titleMissing: true } : {}),
      kind,
      ...(typeof screenedNative === 'string' && screenedNative.length > 0 ? { nativeKind: screenedNative } : {}),
      status,
      trackerState,
    });

    const det = snapshot.details[item.id]!;
    const screenText = (val: string | null | undefined, prose: boolean): string | null | undefined => {
      if (val === null) return null;
      return prose ? screener.prose(val) : screener.short(val);
    };
    details[cleanId] = {
      description: screenText(det.description, true),
      acceptance_criteria: screenText(det.acceptance_criteria, true),
      design: screenText(det.design, true),
      notes: screenText(det.notes, true),
      close_reason: screenText(det.close_reason, true),
      assignee: screenText(det.assignee, false),
      created_by: screenText(det.created_by, false),
      ...(det.started ? { started: det.started } : {}),
      labels: det.labels
        .map((l) => (l === null ? null : screener.short(l)))
        .filter((l): l is string | null => l !== undefined),
      comments: det.comments.map((c) => ({
        actor: screenText(c.actor, false),
        time: c.time ?? null,
        text: screenText(c.text, true),
      })),
      events: det.events.map((e) => {
        const st = screener.short(e.type);
        return {
          type: st === null ? 'withheld' : (st ?? 'updated'),
          time: e.time ?? null,
          actor: screenText(e.actor, false),
          ...(Array.isArray(e.fields) ? { fields: e.fields.filter((f): f is string => typeof f === 'string') } : {}),
          ...(e.from !== undefined ? { from: screenText(e.from, false) } : {}),
          ...(e.to !== undefined ? { to: screenText(e.to, false) } : {}),
          ...(typeof e.related === 'string' && screener.id(e.related) ? { related: e.related } : {}),
        };
      }),
    };
  }

  const gitrefs: TrajectorySnapshot['gitrefs'] = {};
  for (const [sha, ref] of Object.entries(snapshot.gitrefs)) {
    if (!ref || typeof ref !== 'object') continue;
    gitrefs[sha] = {
      time: ref.time,
      subject: ref.subject === null ? null : screener.short(ref.subject),
      ...(ref.inRevision !== undefined ? { inRevision: ref.inRevision } : {}),
    };
  }

  const recentCommits = snapshot.recentCommits?.map((c) => ({
    sha: c.sha,
    time: c.time,
    subject: c.subject === null ? null : screener.short(c.subject),
  }));

  const trackerReason = snapshot.coverage.trackerReason !== undefined
    ? screenRequiredText(snapshot.coverage.trackerReason, screener, 'Tracker reason withheld by screening.', true)
    : undefined;
  const gitReason = snapshot.coverage.gitReason !== undefined
    ? screenRequiredText(snapshot.coverage.gitReason, screener, 'Git reason withheld by screening.', true)
    : undefined;

  const addedFields = screener.counts.withheldFields - beforeFields;
  const addedTitles = screener.counts.withheldTitles - beforeTitles;

  return {
    ...snapshot,
    project: { name: projectName, ...(repoUrl ? { repoUrl } : {}), tracker },
    areas,
    items,
    details,
    gitrefs,
    ...(recentCommits ? { recentCommits } : {}),
    coverage: {
      ...snapshot.coverage,
      ...(trackerReason ? { trackerReason } : {}),
      ...(gitReason ? { gitReason } : {}),
      withheldFields: snapshot.coverage.withheldFields + addedFields,
      withheldTitles: snapshot.coverage.withheldTitles + addedTitles,
    },
  };
}
