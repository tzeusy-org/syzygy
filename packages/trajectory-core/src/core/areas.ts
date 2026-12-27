import { compareText, type AreaRule, type WorkDetail, type WorkItem } from './types.js';

const MAX_AUTO_AREAS = 8;
const MAX_OVERLAY_PATTERN_LEN = 120;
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

function splitTopLevelBranches(structure: string): string[] {
  const branches: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < structure.length; i++) {
    const ch = structure[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === '|' && depth === 0) {
      branches.push(structure.slice(start, i));
      start = i + 1;
    }
  }
  branches.push(structure.slice(start));
  return branches;
}

/**
 * Shared constrained regex compiler for overlay area rules and capability patterns (R4-13 / Neon F-1 / Claude #5 / Neon R2-F4):
 * rejects excess length, backreferences, lookarounds/modifier groups, quantified groups, alternation cascades,
 * and multiplicative backtracking per top-level branch (at most 1 wide quantifier per branch and at most 2 wide
 * branches per pattern; no optional/range/alternation multipliers alongside a wide quantifier — `choiceProduct === 1`
 * and `!hasParenAlt` — or `choiceProduct <= 64` when no wide quantifier is present).
 */
export function compileSafePattern(pattern: string): RegExp | null {
  if (typeof pattern !== 'string' || !pattern || pattern.length > MAX_OVERLAY_PATTERN_LEN) return null;
  if (/(?:^|[^\\])(?:\\\\)*\\[1-9]/.test(pattern)) return null; // no backreferences
  // Replace escaped pairs first, then character classes, so literal `\)`, `\|`, or `[+*]` are not misclassified.
  const noEscapes = pattern.replace(/\\./g, ' ');
  const structure = noEscapes.replace(/\[[^\]]*\]/g, 'x');
  if (/\(\?(?!:)/.test(structure)) return null; // reject lookarounds, named groups, and inline modifier groups
  if (/\)\s*(?:[+*?]|\{\d+)/.test(structure)) return null; // no quantified groups
  const openGroups = structure.match(/\(/g);
  if (openGroups && openGroups.length > 3) return null; // block sequential alternation cascades like (|a)(|a)...
  const altGroups = structure.match(/\([^()]*\|[^()]*\)/g);
  if (altGroups && altGroups.length > 2) return null;
  const totalAlts = structure.match(/\|/g);
  if (totalAlts && totalAlts.length > 12) return null;

  let wideBranchCount = 0;
  for (const branch of splitTopLevelBranches(structure)) {
    // Strip non-capturing `(?:` markers so `?` inside `(?:a|b)` is not counted as an optional quantifier.
    const normalized = branch.replace(/\(\?:/g, '(');
    let wideQuantifiers = 0;
    let choiceProduct = 1;
    let hasParenAlt = false;
    let depth = 0;
    const altCounts: number[] = [];
    for (let i = 0; i < normalized.length; i++) {
      const ch = normalized[i];
      if (ch === '(') {
        depth++;
        altCounts.push(1);
      } else if (ch === ')' && depth > 0) {
        const count = altCounts.pop() ?? 1;
        depth--;
        if (count > 1) {
          hasParenAlt = true;
          choiceProduct *= count;
        }
      } else if (ch === '|' && depth > 0) {
        altCounts[altCounts.length - 1] = (altCounts[altCounts.length - 1] ?? 1) + 1;
      }
    }

    const quantRe = /(?:([+*?])|\{(\d+)(?:,(\d*))?\})\??/g;
    let qm: RegExpExecArray | null;
    while ((qm = quantRe.exec(normalized)) !== null) {
      if (qm[1] === '*' || qm[1] === '+') {
        wideQuantifiers++;
      } else if (qm[1] === '?') {
        choiceProduct *= 2;
      } else {
        const min = Number(qm[2]);
        const maxRaw = qm[3];
        if (maxRaw === undefined) {
          // Fixed repetition `{m}` introduces no backtracking choices.
        } else if (maxRaw === '') {
          wideQuantifiers++; // `{m,}` unbounded
        } else {
          const max = Number(maxRaw);
          if (max < min) return null;
          if (max - min > 16) wideQuantifiers++;
          else if (max > min) choiceProduct *= max - min + 1;
        }
      }
      if (wideQuantifiers > 1 || choiceProduct > 64) return null;
    }
    if (wideQuantifiers === 1) {
      wideBranchCount++;
      // Disallow optional/range/alternation multipliers in the same branch as a wide quantifier and cap wide branches to <= 2 (Neon R2-F4).
      if (wideBranchCount > 2 || choiceProduct > 1 || hasParenAlt) return null;
    }
  }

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
      regex: rule.pattern ? compileSafePattern(rule.pattern) : null,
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
    // Stop immediately on either a cycle OR an already-cached ancestor (strict O(V) total work, R4-12).
    while (cur && !seenAt.has(cur) && !epicCache.has(cur)) {
      seenAt.set(cur, path.length);
      path.push(cur);
      const node = byId.get(cur);
      if (!node) break;
      cur = node.parent;
    }

    let resolveEnd = path.length - 1;
    let topSoFar: string | null = null;

    if (cur && seenAt.has(cur)) {
      // Parent walk hit a cycle: choose deterministic canonical epic strictly INSIDE the cycle (or null if none, R4-12 / Neon #3).
      const cycleStart = seenAt.get(cur)!;
      const cycleEpics = path
        .slice(cycleStart)
        .filter((nodeId) => byId.get(nodeId)?.kind === 'epic')
        .sort(compareText);
      const chosen = cycleEpics[0] ?? null;
      for (const nodeId of path.slice(cycleStart)) {
        epicCache.set(nodeId, chosen);
      }
      if (chosen !== null) {
        for (let i = 0; i < cycleStart; i++) {
          epicCache.set(path[i]!, chosen);
        }
        return chosen;
      }
      resolveEnd = cycleStart - 1;
    } else if (cur && epicCache.has(cur)) {
      topSoFar = epicCache.get(cur)!;
    }

    // Resolve prefix from closest-to-root down toward `id` so every node gets its exact top-most epic order-independently.
    for (let i = resolveEnd; i >= 0; i--) {
      const nodeId = path[i]!;
      const node = byId.get(nodeId);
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
    // Pick the highest-ranked auto-derived label area (lowest index) independent of label enumeration order (VIS-7, R1-05).
    let bestIdx = Number.POSITIVE_INFINITY;
    for (const l of labels) {
      const idx = labelToArea.get(l.toLowerCase());
      if (idx !== undefined && idx < bestIdx) {
        bestIdx = idx;
      }
    }
    item.area = Number.isFinite(bestIdx) ? bestIdx : ensureFallback();
  }

  if (areas.length === 0) areas.push(FALLBACK_AREA);
  return { areas, areaSource: 'auto-derived' };
}
