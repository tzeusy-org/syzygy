import { compareText, type AreaRule, type WorkDetail, type WorkItem } from './types.js';

const MAX_AUTO_AREAS = 8;
const MAX_OVERLAY_PATTERN_LEN = 160;
const FALLBACK_AREA = 'Other work';

/** Shorten an epic title into a readable 2–4 word workstream label without mutating source titles. */
function shortenAreaLabel(raw: string): string {
  const cleaned = raw
    .replace(/^\[[^\]]+\]\s*/, '')
    .replace(/^(?:epic|track|phase|milestone|capability)\s*[:#-]*\s*/i, '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Core track';
  const beforeColon = cleaned.split(/[:—–-]\s+/)[0]?.trim() || cleaned;
  const candidate = beforeColon.length >= 6 && beforeColon.length <= 34 ? beforeColon : cleaned;
  if (candidate.length <= 30) return candidate;
  const words = candidate.split(' ').slice(0, 4).join(' ');
  return words.length <= 32 ? words : `${words.slice(0, 29).trimEnd()}…`;
}

function titleCaseLabel(label: string): string {
  return label
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

/** Reject unsafe regex patterns (excess length or nested quantifiers) before compilation. */
function compileBoundedRegex(pattern: string): RegExp | null {
  if (!pattern || pattern.length > MAX_OVERLAY_PATTERN_LEN) return null;
  if (/([+*]|\{\d+,\d*\})\s*\)\s*([+*?]|\{\d+)/.test(pattern)) return null;
  try {
    return new RegExp(pattern, 'i');
  } catch {
    return null;
  }
}

/**
 * Deterministic, order-independent workstream area assignment:
 * 1. If `overlayRules` are supplied, applies them in order (epics -> labels -> title pattern),
 *    falling back to "Other work".
 * 2. Otherwise auto-derives up to 8 areas from top-most epics (choosing a deterministic
 *    representative across cyclic parent chains) or top labels, keeping output compact.
 */
export function assignAreas(
  items: WorkItem[],
  details: Record<string, WorkDetail>,
  overlayRules?: AreaRule[],
): { areas: string[]; areaSource: 'overlay' | 'auto-derived' } {
  if (overlayRules && overlayRules.length > 0) {
    const names = overlayRules.map((r) => r.name);
    if (!names.includes(FALLBACK_AREA)) names.push(FALLBACK_AREA);
    const fallbackIdx = names.indexOf(FALLBACK_AREA);
    const compiled = overlayRules.map((rule, idx) => ({
      idx,
      epics: new Set(rule.epics ?? []),
      labels: new Set((rule.labels ?? []).map((l) => l.toLowerCase())),
      regex: rule.pattern ? compileBoundedRegex(rule.pattern) : null,
    }));

    for (const item of items) {
      const det = details[item.id];
      const itemLabels = (det?.labels ?? [])
        .filter((l): l is string => typeof l === 'string' && l.length > 0)
        .map((l) => l.toLowerCase());
      const prefix = item.id.split('.')[0] ?? item.id;
      const parentPrefix = item.parent?.split('.')[0];
      let matched = fallbackIdx;
      for (const rule of compiled) {
        if (
          rule.epics.has(item.id) ||
          rule.epics.has(prefix) ||
          (item.parent && rule.epics.has(item.parent)) ||
          (parentPrefix && rule.epics.has(parentPrefix))
        ) {
          matched = rule.idx;
          break;
        }
        if (rule.labels.size > 0 && itemLabels.some((l) => rule.labels.has(l))) {
          matched = rule.idx;
          break;
        }
        if (rule.regex && rule.regex.test(item.name.slice(0, 500))) {
          matched = rule.idx;
          break;
        }
      }
      item.area = matched;
    }
    return { areas: names, areaSource: 'overlay' };
  }

  const byId = new Map(items.map((t) => [t.id, t]));
  const epicCache = new Map<string, string | null>();
  const topEpicOf = (id: string): string | null => {
    if (epicCache.has(id)) return epicCache.get(id)!;
    const path: string[] = [];
    const seenAt = new Map<string, number>();
    let cur: string | undefined = id;
    let highestEpic: string | null = null;
    while (cur && !seenAt.has(cur)) {
      seenAt.set(cur, path.length);
      path.push(cur);
      const node = byId.get(cur);
      if (!node) break;
      if (node.kind === 'epic') highestEpic = node.id;
      cur = node.parent;
    }
    // If the parent walk hit a cycle, pick a deterministic canonical epic inside the cycle component (R3-25).
    if (cur && seenAt.has(cur)) {
      const cycleStart = seenAt.get(cur)!;
      const cycleEpics = path
        .slice(cycleStart)
        .filter((nodeId) => byId.get(nodeId)?.kind === 'epic')
        .sort(compareText);
      const chosen = cycleEpics[0] ?? highestEpic;
      for (const nodeId of path.slice(cycleStart)) {
        epicCache.set(nodeId, chosen);
      }
      // Prefix nodes outside the cycle take the cycle's epic if one exists, else the highest epic seen before the cycle.
      if (cycleEpics.length > 0) {
        for (let i = 0; i < cycleStart; i++) {
          epicCache.set(path[i]!, chosen);
        }
        return chosen;
      }
    }
    // Acyclic resolution: walk from root back toward `id` so every ancestor gets its exact top-most epic order-independently.
    let topSoFar: string | null = null;
    for (let i = path.length - 1; i >= 0; i--) {
      const nodeId = path[i]!;
      const node = byId.get(nodeId);
      if (epicCache.has(nodeId)) {
        const cached = epicCache.get(nodeId)!;
        if (cached !== null) topSoFar = cached;
        continue;
      }
      if (topSoFar === null && node?.kind === 'epic') {
        topSoFar = nodeId;
      }
      epicCache.set(nodeId, topSoFar);
    }
    return epicCache.get(id) ?? null;
  };

  // Count members per top-most epic and per non-trivial admitted label.
  const epicCounts = new Map<string, number>();
  const labelCounts = new Map<string, number>();
  for (const item of items) {
    const ep = topEpicOf(item.id);
    if (ep) {
      epicCounts.set(ep, (epicCounts.get(ep) ?? 0) + 1);
    }
    const labels = (details[item.id]?.labels ?? []).filter((l): l is string => typeof l === 'string' && l.length > 0);
    for (const label of labels) {
      const key = label.toLowerCase();
      if (key.length < 2 || /^(?:p[0-4]|open|closed|blocked|bug|task|epic|feature)$/.test(key)) continue;
      labelCounts.set(key, (labelCounts.get(key) ?? 0) + 1);
    }
  }

  const chosenEpics = [...epicCounts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]))
    .slice(0, MAX_AUTO_AREAS - 1)
    .map(([id]) => id);

  const areas: string[] = [];
  const epicToArea = new Map<string, number>();
  const usedNames = new Set<string>();
  for (const epicId of chosenEpics) {
    const epic = byId.get(epicId);
    const base = epic && !epic.titleWithheld ? shortenAreaLabel(epic.name) : `Track ${epicId}`;
    let label = base;
    if (usedNames.has(label)) label = `${base} (${epicId})`;
    usedNames.add(label);
    epicToArea.set(epicId, areas.length);
    areas.push(label);
  }

  const remainingSlots = Math.max(0, MAX_AUTO_AREAS - 1 - areas.length);
  const labelToArea = new Map<string, number>();
  if (remainingSlots > 0) {
    const topLabels = [...labelCounts.entries()]
      .filter(([, count]) => count >= 2)
      .sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]))
      .slice(0, remainingSlots);
    for (const [key] of topLabels) {
      const label = titleCaseLabel(key);
      if (usedNames.has(label)) continue;
      usedNames.add(label);
      labelToArea.set(key, areas.length);
      areas.push(label);
    }
  }

  let fallbackIdx = areas.indexOf(FALLBACK_AREA);
  const ensureFallback = (): number => {
    if (fallbackIdx < 0) {
      fallbackIdx = areas.length;
      areas.push(FALLBACK_AREA);
    }
    return fallbackIdx;
  };

  for (const item of items) {
    const ep = topEpicOf(item.id);
    if (ep && epicToArea.has(ep)) {
      item.area = epicToArea.get(ep)!;
      continue;
    }
    const labels = (details[item.id]?.labels ?? []).filter((l): l is string => typeof l === 'string' && l.length > 0);
    let found = -1;
    for (const l of labels) {
      const idx = labelToArea.get(l.toLowerCase());
      if (idx !== undefined) {
        found = idx;
        break;
      }
    }
    item.area = found >= 0 ? found : ensureFallback();
  }

  if (areas.length === 0) areas.push(FALLBACK_AREA);
  return { areas, areaSource: 'auto-derived' };
}
