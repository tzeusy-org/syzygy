import { compareText, type AreaRule, type ScreenedText, type WorkDetail, type WorkItem } from './types.js';

export const DEFAULT_OTHER_AREA = 'Other work';

/**
 * Derive workstream area names and assign each item an area index.
 *
 * - When `rules` are provided (via an editorial overlay), rules are matched in order:
 *   epic prefix -> label match -> title regex pattern. Unmatched items land in "Other work".
 * - When no rules are provided (cold one-shot run on any repository), areas are
 *   deterministically derived from the repo's own structure:
 *   1. Open/populated top-level epics (capped to top 6 by child count for readable heat map),
 *   2. Common non-meta labels (when epics leave items ungrouped),
 *   3. Fallback "Other work".
 */
export function assignAreas(
  items: WorkItem[],
  details: Record<string, WorkDetail>,
  rules?: AreaRule[],
  maxAutoAreas = 9,
): { areas: string[]; areaSource: 'overlay' | 'auto-derived' } {
  if (rules && rules.length > 0) {
    const areas = rules.map((r) => r.name);
    const otherIdx = areas.indexOf(DEFAULT_OTHER_AREA);
    const compiled = rules.map((r) => {
      let regex: RegExp | undefined;
      if (r.pattern) {
        try {
          regex = new RegExp(r.pattern, 'i');
        } catch {
          regex = undefined;
        }
      }
      return {
        epics: new Set((r.epics ?? []).map((e) => e.toLowerCase())),
        labels: new Set((r.labels ?? []).map((l) => l.toLowerCase())),
        regex,
      };
    });
    let needsOther = false;
    for (const item of items) {
      const rootId = item.id.split('.')[0]?.toLowerCase() ?? '';
      const parentRoot = item.parent?.split('.')[0]?.toLowerCase() ?? '';
      const labels = (details[item.id]?.labels ?? [])
        .filter((l): l is string => typeof l === 'string' && l.length > 0)
        .map((l) => l.toLowerCase());
      let matched = -1;
      for (let i = 0; i < compiled.length; i++) {
        const c = compiled[i]!;
        if (c.epics.has(rootId) || (parentRoot && c.epics.has(parentRoot))) {
          matched = i;
          break;
        }
        if (labels.some((l) => c.labels.has(l))) {
          matched = i;
          break;
        }
        if (c.regex && c.regex.test(item.name)) {
          matched = i;
          break;
        }
      }
      if (matched >= 0) {
        item.area = matched;
      } else if (otherIdx >= 0) {
        item.area = otherIdx;
      } else {
        needsOther = true;
        item.area = areas.length;
      }
    }
    if (needsOther) areas.push(DEFAULT_OTHER_AREA);
    return { areas, areaSource: 'overlay' };
  }

  // Auto-derive from the repository's own epics and labels.
  const byId = new Map<string, WorkItem>();
  for (const item of items) byId.set(item.id, item);

  // Order-independent O(V) top-most epic resolver (never depends on item enumeration order).
  const topEpicMemo = new Map<string, string | null>();
  const resolveTopEpic = (start: WorkItem): string | undefined => {
    const cached = topEpicMemo.get(start.id);
    if (cached !== undefined) return cached ?? undefined;
    const chain: WorkItem[] = [];
    const seen = new Set<string>();
    let cur: WorkItem | undefined = start;
    let ancestorEpic: string | null = null;
    while (cur && !seen.has(cur.id)) {
      const hit = topEpicMemo.get(cur.id);
      if (hit !== undefined) {
        ancestorEpic = hit;
        break;
      }
      seen.add(cur.id);
      chain.push(cur);
      if (!cur.parent) break;
      cur = byId.get(cur.parent);
    }
    // Walk backward from the highest ancestor down to start so every node receives the exact
    // highest epic on its path (or itself if it is an epic with no epic ancestor).
    let runningEpic: string | null = ancestorEpic;
    for (let i = chain.length - 1; i >= 0; i--) {
      const node = chain[i]!;
      if (runningEpic === null && node.kind === 'epic') {
        runningEpic = node.id;
      }
      topEpicMemo.set(node.id, runningEpic);
    }
    return topEpicMemo.get(start.id) ?? undefined;
  };

  const epicCounts = new Map<string, number>();
  const itemEpic = new Map<string, string>();
  for (const item of items) {
    const epic = resolveTopEpic(item);
    if (epic) {
      itemEpic.set(item.id, epic);
      epicCounts.set(epic, (epicCounts.get(epic) ?? 0) + 1);
    }
  }

  const labelCounts = new Map<string, number>();
  const itemLabels = new Map<string, string[]>();
  const ignoreLabel = /^(?:complexity:|package:|landed-|owner-input$|no-dispatch$)/i;
  for (const item of items) {
    const raw = details[item.id]?.labels ?? [];
    const usable = raw.filter((l): l is string => typeof l === 'string' && l.length > 0 && !ignoreLabel.test(l));
    if (usable.length > 0) {
      itemLabels.set(item.id, usable);
      if (!itemEpic.has(item.id)) {
        for (const l of usable) labelCounts.set(l, (labelCounts.get(l) ?? 0) + 1);
      }
    }
  }

  const topEpics = [...epicCounts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]))
    .slice(0, Math.min(maxAutoAreas, 6));

  const remainingSlots = Math.max(0, maxAutoAreas - topEpics.length);
  const topLabels = [...labelCounts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]))
    .slice(0, remainingSlots);

  const areas: string[] = [];
  const epicToArea = new Map<string, number>();
  const labelToArea = new Map<string, number>();

  for (const [epicId] of topEpics) {
    const epicItem = byId.get(epicId);
    const shortTitle = cleanAreaTitle(epicItem?.name, epicId);
    const idx = areas.length;
    areas.push(shortTitle);
    epicToArea.set(epicId, idx);
  }
  for (const [label] of topLabels) {
    const idx = areas.length;
    areas.push(label);
    labelToArea.set(label, idx);
  }

  let needsOther = false;
  const otherFallback = areas.length;
  for (const item of items) {
    const epic = itemEpic.get(item.id);
    if (epic && epicToArea.has(epic)) {
      item.area = epicToArea.get(epic)!;
      continue;
    }
    const labels = itemLabels.get(item.id) ?? [];
    const matchedLabel = labels.find((l) => labelToArea.has(l));
    if (matchedLabel !== undefined) {
      item.area = labelToArea.get(matchedLabel)!;
      continue;
    }
    needsOther = true;
    item.area = otherFallback;
  }

  if (needsOther || areas.length === 0) {
    areas.push(DEFAULT_OTHER_AREA);
  }
  return { areas, areaSource: 'auto-derived' };
}

function cleanAreaTitle(title: ScreenedText, fallbackId: string): string {
  if (!title || title === 'Title withheld') return fallbackId;
  const stripped = title.replace(/^epic:\s*/i, '').trim();
  if (stripped.length <= 28) return stripped;
  const cut = stripped.slice(0, 27);
  const space = cut.lastIndexOf(' ');
  return `${(space > 14 ? cut.slice(0, space) : cut).replace(/[,:;—-]+$/, '')}…`;
}
