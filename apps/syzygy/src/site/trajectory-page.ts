// `syzygy site trajectory page`: renders `<out>/trajectory/index.html` from `data/trajectory.json`
// plus optional `data/polaris.json` and `data/orrery.json` siblings.
// Zero network loads; accessible inline SVG dependency path + text-equivalent table;
// never labels closed/merged items as "done", "complete", or "verified".
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resolvePathIntent } from '../path-intent.js';
import {
  isActiveGoal,
  unwrapFact,
  validateCaptureRecord,
  validateSurfaceRecord,
  writeFileAtomic,
  type EpistemicLabel,
  type SurfaceEntity,
  type SurfaceLink,
  type SurfaceRecord,
} from './contract.js';
import { escapeHtml, renderPageShell } from './shell.js';
import { computeOpenDependencyMetrics, type OpenDependencyMetrics } from './trajectory.js';

export interface TrajectoryPageResult {
  readonly ok: true;
  readonly outDir: string;
  readonly pagePath: string;
  readonly openRendered: number;
  readonly deferredRendered: number;
  readonly closedRendered: number;
  readonly topBottleneckId: string | null;
}

interface TrajectoryPageError {
  readonly ok: false;
  readonly error: string;
}

const FOLD_THRESHOLD = 10;
const MAX_JSON_FILE_BYTES = 32 * 1024 * 1024;
const FORBIDDEN_CLOSED_STATUS_RE = /\b(?:done|complete|completed|verified)\b/iu;

const TRAJECTORY_PAGE_STYLE = `<style>
.traj-figure-wrap {
  overflow-x: auto;
  max-width: 100%;
}
.traj-figure-svg {
  display: block;
  width: 100%;
  height: auto;
  max-width: 62rem;
  margin: 0 auto;
}
.state-badge {
  display: inline-block;
  font-size: 0.76rem;
  font-weight: 700;
  padding: 0.1rem 0.45rem;
  border-radius: 3px;
  border: 1px solid var(--border-strong);
  background: var(--bg-subtle);
  color: var(--text-primary);
}
.state-badge.state-blocked {
  background: #fdf2f2;
  color: #7f1d1d;
  border-color: #b91c1c;
}
.state-badge.state-active {
  background: #e6f4ea;
  color: #13522b;
  border-color: #1e7a41;
}
.state-badge.state-review {
  background: #e8f1fb;
  color: #10457a;
  border-color: #1b65ad;
}
.state-badge.state-deferred {
  background: #f1f5f9;
  color: #475569;
  border-style: dashed;
}
.role-badge {
  display: inline-block;
  font-size: 0.74rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  padding: 0.1rem 0.45rem;
  border-radius: 3px;
  text-transform: uppercase;
}
.role-bottleneck {
  background: #fff4e5;
  color: #7c2d12;
  border: 1.5px solid #b45309;
}
.role-blocked {
  background: #fdf2f2;
  color: #7f1d1d;
  border: 1.5px solid #b91c1c;
}
.entity-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.65rem;
  margin-bottom: 0.5rem;
}
.work-facts-dl {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
  gap: 0.45rem 1rem;
  margin: 0.5rem 0 0.75rem;
  padding: 0.6rem 0.75rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  font-size: 0.88rem;
}
.work-facts-dl div {
  margin: 0;
}
.work-facts-dl dt {
  font-weight: 700;
  color: var(--text-secondary);
  font-size: 0.8rem;
}
.work-facts-dl dd {
  margin: 0.1rem 0 0;
}
.work-links-group {
  margin-top: 0.6rem;
  padding-top: 0.45rem;
  border-top: 1px solid var(--border-color);
}
.work-links-group h4 {
  font-size: 0.9rem;
  margin: 0 0 0.25rem;
  color: var(--text-secondary);
}
.dest-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 6px;
  padding: 0.9rem 1rem;
}
.dest-card h3 {
  margin: 0 0 0.35rem;
  font-size: 1rem;
}
.traj-deferred-section {
  background: #f8fafc;
  border: 1px dashed var(--border-strong);
  border-radius: 6px;
  padding: 1rem;
  margin: 1.5rem 0;
}
.traj-deferred-section > h2 {
  margin-top: 0;
}
</style>`;

function normalizeLabel(label: string): EpistemicLabel {
  if (label === 'observed' || label === 'inferred' || label === 'unknown') return label;
  return 'unknown';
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

function readOptionalSurface(
  outReal: string,
  surface: 'polaris' | 'orrery',
  expectedRevision: string | null,
): SurfaceRecord | null {
  const raw = readJsonFile(path.join(outReal, 'data', `${surface}.json`));
  if (!raw.ok) return null;
  const validated = validateSurfaceRecord(raw.data, surface);
  if (!validated.ok) return null;
  if (validated.value.revision !== expectedRevision) return null;
  return validated.value;
}

function hasReadSource(record: SurfaceRecord | null): boolean {
  return record !== null && record.sources.some((s) => s.status === 'read' || s.status === 'partial');
}

function factText(entity: SurfaceEntity, key: string): string {
  const val = unwrapFact(entity.facts[key]);
  if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  return 'unknown';
}

function renderFactOrUnknown(value: string): string {
  if (value === 'unknown') return '<span class="label unknown">unknown</span>';
  return escapeHtml(value);
}

function formatClosedTrackerState(raw: string): string {
  if (raw === 'unknown') return 'closed';
  if (FORBIDDEN_CLOSED_STATUS_RE.test(raw.trim())) {
    return 'closed (tracker activity state)';
  }
  return raw;
}

function renderFoldableLinkList(itemsHtml: readonly string[], noun: string): string {
  if (itemsHtml.length > FOLD_THRESHOLD) {
    return `<details class="folded-links">
              <summary>Show all ${itemsHtml.length} ${escapeHtml(noun)}</summary>
              <ul class="link-list">
                ${itemsHtml.join('\n                ')}
              </ul>
            </details>`;
  }
  return `<ul class="link-list">
            ${itemsHtml.join('\n            ')}
          </ul>`;
}

function formatSourceRefDisplay(ref: string, sourceLocators: ReadonlyMap<string, string>): string {
  const hashIdx = ref.indexOf('#');
  const baseId = hashIdx >= 0 ? ref.slice(0, hashIdx) : ref;
  const anchor = hashIdx >= 0 ? ref.slice(hashIdx) : '';
  const locator = sourceLocators.get(baseId);
  if (locator === undefined) return ref;
  return `${locator} (${baseId}${anchor})`;
}

function truncateSvgText(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/gu, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1).trimEnd()}…`;
}

function renderDestinationsSection(params: {
  readonly goalsSurface: SurfaceRecord | null;
  readonly goalsObserved: boolean;
  readonly openEntities: readonly SurfaceEntity[];
  readonly openEntityMap: ReadonlyMap<string, SurfaceEntity>;
  readonly trajectoryLinks: readonly SurfaceLink[];
}): string {
  const { goalsSurface, goalsObserved, openEntityMap, trajectoryLinks } = params;
  if (goalsSurface === null) {
    return '<p><span class="label unknown">unknown</span> — Polaris goal data is not yet available, so goal destinations cannot be listed.</p>';
  }
  if (!goalsObserved) {
    return '<p><span class="label unknown">unknown</span> — Polaris had no read or partial sources, so goal destinations are unknown.</p>';
  }
  const activeGoals = goalsSurface.entities.filter(isActiveGoal);
  if (activeGoals.length === 0) {
    return '<p class="muted">No active goals were recorded in Polaris.</p>';
  }

  const servingOpenByGoal = new Map<string, { readonly work: SurfaceEntity; readonly link: SurfaceLink }[]>();
  for (const link of trajectoryLinks) {
    if (link.relation !== 'serves') continue;
    const work = openEntityMap.get(link.from);
    if (work === undefined) continue;
    const list = servingOpenByGoal.get(link.to) ?? [];
    list.push({ work, link });
    servingOpenByGoal.set(link.to, list);
  }

  const cards = activeGoals.map((goal) => {
    const serving = servingOpenByGoal.get(goal.id) ?? [];
    let body: string;
    if (serving.length === 0) {
      body = '<p class="muted">No open work serving this goal.</p>';
    } else {
      const items = serving.map(({ work, link }) => {
        const state = factText(work, 'state');
        const linkLabel = normalizeLabel(link.label);
        const why = link.why ? ` — ${escapeHtml(link.why)}` : '';
        return `<li><a href="#${escapeHtml(work.id)}">${escapeHtml(work.title)}</a> <span class="entity-id">${escapeHtml(work.id)}</span> <span class="state-badge state-${escapeHtml(state)}">${escapeHtml(state)}</span> <span class="label ${linkLabel}">${linkLabel}</span>${why}</li>`;
      });
      body = renderFoldableLinkList(items, 'open serving work items');
    }
    return `<article class="dest-card">
          <h3><a href="../polaris/index.html#${escapeHtml(goal.id)}">${escapeHtml(goal.title)}</a></h3>
          <p class="entity-id">${escapeHtml(goal.id)}</p>
          ${body}
        </article>`;
  });

  return `<div class="card-grid">
        ${cards.join('\n        ')}
      </div>`;
}

function renderDependencyPathSection(params: {
  readonly openEntities: readonly SurfaceEntity[];
  readonly openEntityMap: ReadonlyMap<string, SurfaceEntity>;
  readonly openRequiresLinks: readonly SurfaceLink[];
  readonly metrics: OpenDependencyMetrics;
}): string {
  const { openEntities, openEntityMap, openRequiresLinks, metrics } = params;

  if (openEntities.length === 0) {
    return `<figure>
        <div class="traj-figure-wrap">
          <svg class="traj-figure-svg" viewBox="0 0 640 110" role="img" aria-labelledby="dep-path-title dep-path-desc" xmlns="http://www.w3.org/2000/svg">
            <title id="dep-path-title">Open work dependency path</title>
            <desc id="dep-path-desc">No open work items are recorded in this capture.</desc>
            <rect x="12" y="16" width="616" height="78" rx="6" fill="#f8fafc" stroke="#94a3b8" stroke-dasharray="4 3"/>
            <text x="320" y="60" text-anchor="middle" font-size="14" font-family="ui-sans-serif, system-ui, sans-serif" fill="#475569">No open work items recorded.</text>
          </svg>
        </div>
        <figcaption>No open work items exist to plot on the dependency path.</figcaption>
      </figure>
      <div class="table-wrap">
        <table data-trajectory-table="dependency-path">
          <thead>
            <tr>
              <th scope="col">Work item</th>
              <th scope="col">State</th>
              <th scope="col">Prerequisites (requires)</th>
              <th scope="col">Clears (open dependents)</th>
              <th scope="col">Role</th>
            </tr>
          </thead>
          <tbody>
            <tr><td colspan="5" class="muted">No open work items recorded.</td></tr>
          </tbody>
        </table>
      </div>`;
  }

  // Sort open items for consistent display: bottleneck first, then highest clearsCount, then blocked, then id.
  const sortedOpen = [...openEntities].sort((a, b) => {
    if (a.id === metrics.topBottleneckId) return -1;
    if (b.id === metrics.topBottleneckId) return 1;
    const clearsDiff = (metrics.clearsCount.get(b.id) ?? 0) - (metrics.clearsCount.get(a.id) ?? 0);
    if (clearsDiff !== 0) return clearsDiff;
    const aBlocked = factText(a, 'state') === 'blocked' ? 1 : 0;
    const bBlocked = factText(b, 'state') === 'blocked' ? 1 : 0;
    if (bBlocked !== aBlocked) return bBlocked - aBlocked;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  // Select nodes for the inline SVG (items participating in open requires edges, else up to 16 open items).
  const participatingIds = new Set<string>();
  for (const link of openRequiresLinks) {
    participatingIds.add(link.from);
    participatingIds.add(link.to);
  }
  const graphCandidates = participatingIds.size > 0
    ? sortedOpen.filter((e) => participatingIds.has(e.id))
    : sortedOpen;
  const svgNodes = graphCandidates.slice(0, 16);
  const svgTruncatedNote =
    graphCandidates.length > svgNodes.length
      ? ` (showing ${svgNodes.length} of ${graphCandidates.length})`
      : '';
  const svgNodeSet = new Set(svgNodes.map((e) => e.id));
  const svgEdges = openRequiresLinks.filter((l) => svgNodeSet.has(l.from) && svgNodeSet.has(l.to));

  // Compute cycle-safe topological columns (layer 0 = prerequisites with no open prereqs in svgNodeSet).
  const layerOf = new Map<string, number>();
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const node of svgNodes) {
    inDegree.set(node.id, 0);
    adj.set(node.id, []);
  }
  for (const edge of svgEdges) {
    // edge.from requires edge.to => edge.to sits left of edge.from
    adj.get(edge.to)!.push(edge.from);
    inDegree.set(edge.from, (inDegree.get(edge.from) ?? 0) + 1);
  }
  const queue: string[] = [];
  for (const node of svgNodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      layerOf.set(node.id, 0);
      queue.push(node.id);
    }
  }
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curLayer = layerOf.get(cur) ?? 0;
    for (const next of adj.get(cur) ?? []) {
      layerOf.set(next, Math.max(layerOf.get(next) ?? 0, curLayer + 1));
      const rem = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, rem);
      if (rem === 0) queue.push(next);
    }
  }
  // Assign any cycle members deterministically to the next layer.
  const maxAssignedLayer = [...layerOf.values()].reduce((m, v) => Math.max(m, v), 0);
  for (const node of svgNodes) {
    if (!layerOf.has(node.id)) {
      layerOf.set(node.id, maxAssignedLayer + 1);
    }
  }

  const columns = new Map<number, SurfaceEntity[]>();
  for (const node of svgNodes) {
    const col = layerOf.get(node.id) ?? 0;
    const list = columns.get(col) ?? [];
    list.push(node);
    columns.set(col, list);
  }
  const colIndices = [...columns.keys()].sort((a, b) => a - b);
  const boxW = 190;
  const boxH = 66;
  const gapX = 54;
  const gapY = 20;
  const padX = 24;
  const padY = 28;
  const maxRows = colIndices.reduce((m, c) => Math.max(m, columns.get(c)!.length), 1);
  const svgW = Math.max(540, padX * 2 + colIndices.length * boxW + Math.max(0, colIndices.length - 1) * gapX);
  const svgH = Math.max(150, padY * 2 + maxRows * boxH + Math.max(0, maxRows - 1) * gapY + 24);

  const pos = new Map<string, { readonly x: number; readonly y: number }>();
  colIndices.forEach((colIdx, ci) => {
    const colNodes = columns.get(colIdx)!;
    colNodes.forEach((node, ri) => {
      pos.set(node.id, {
        x: padX + ci * (boxW + gapX),
        y: padY + ri * (boxH + gapY),
      });
    });
  });

  const edgeSvg = svgEdges
    .map((edge) => {
      const prereqPos = pos.get(edge.to);
      const depPos = pos.get(edge.from);
      if (prereqPos === undefined || depPos === undefined) return '';
      const x1 = prereqPos.x + boxW;
      const y1 = prereqPos.y + boxH / 2;
      const x2 = depPos.x;
      const y2 = depPos.y + boxH / 2;
      if (x2 <= x1) {
        // Back-edge (cycle): draw a curved arc above the nodes.
        const midX = (x1 + x2) / 2;
        const arcY = Math.min(y1, y2) - 24;
        return `<path d="M ${x1} ${y1} Q ${midX} ${arcY} ${x2} ${y2}" fill="none" stroke="#92400e" stroke-width="1.75" stroke-dasharray="4 3" marker-end="url(#dep-arrow)"/>`;
      }
      const midX = (x1 + x2) / 2;
      return `<path d="M ${x1} ${y1} C ${midX} ${y1} ${midX} ${y2} ${x2} ${y2}" fill="none" stroke="#475569" stroke-width="1.75" marker-end="url(#dep-arrow)"/>`;
    })
    .join('\n          ');

  const nodeSvg = svgNodes
    .map((node) => {
      const p = pos.get(node.id)!;
      const state = factText(node, 'state');
      const isBottleneck = node.id === metrics.topBottleneckId;
      const isBlocked = state === 'blocked' || (metrics.openPrereqs.get(node.id)?.length ?? 0) > 0;
      const clears = metrics.clearsCount.get(node.id) ?? 0;

      const fill = isBottleneck ? '#fff4e5' : isBlocked ? '#fdf2f2' : '#ffffff';
      const stroke = isBottleneck ? '#b45309' : isBlocked ? '#b91c1c' : '#64748b';
      const strokeWidth = isBottleneck || isBlocked ? '2.25' : '1.25';
      const dash = isBlocked && !isBottleneck ? ' stroke-dasharray="5 3"' : '';
      const badgeParts: string[] = [];
      if (isBottleneck) badgeParts.push(`BOTTLENECK (clears ${clears})`);
      if (isBlocked) badgeParts.push('BLOCKED');
      const badgeText = badgeParts.length > 0 ? badgeParts.join(' · ') : state;
      const badgeFill = isBottleneck ? '#7c2d12' : isBlocked ? '#7f1d1d' : '#475569';

      // NEVER emit id="work:..." inside <svg> (Check 4 requires each entity ID to appear once on its owning entity element).
      return `<g data-dep-node="${escapeHtml(node.id)}">
            <rect x="${p.x}" y="${p.y}" width="${boxW}" height="${boxH}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}"${dash}/>
            <text x="${p.x + 10}" y="${p.y + 18}" font-size="11" font-weight="700" font-family="ui-monospace, SFMono-Regular, monospace" fill="#14191f">${escapeHtml(truncateSvgText(node.id, 24))}</text>
            <text x="${p.x + 10}" y="${p.y + 36}" font-size="12" font-family="ui-sans-serif, system-ui, sans-serif" fill="#14191f">${escapeHtml(truncateSvgText(node.title, 26))}</text>
            <text x="${p.x + 10}" y="${p.y + 54}" font-size="10.5" font-weight="700" font-family="ui-sans-serif, system-ui, sans-serif" fill="${badgeFill}">${escapeHtml(truncateSvgText(badgeText, 28))}</text>
          </g>`;
    })
    .join('\n          ');

  const descSummary =
    svgEdges.length > 0
      ? `Open dependency graph showing ${svgNodes.length} work item(s)${svgTruncatedNote} and ${svgEdges.length} prerequisite edge(s).${metrics.topBottleneckId !== null ? ` Top bottleneck: ${metrics.topBottleneckId}.` : ''}`
      : `Showing ${svgNodes.length} open work item(s)${svgTruncatedNote}; no recorded open blocking dependencies.`;

  const tableRows = sortedOpen.map((entity) => {
    const state = factText(entity, 'state');
    const prereqs = metrics.openPrereqs.get(entity.id) ?? [];
    const clears = metrics.clearsCount.get(entity.id) ?? 0;
    const direct = metrics.directDependents.get(entity.id)?.length ?? 0;
    const isBottleneck = entity.id === metrics.topBottleneckId;
    const isBlocked = state === 'blocked' || prereqs.length > 0;

    const prereqHtml =
      prereqs.length > 0
        ? prereqs
            .map((pid) => {
              const target = openEntityMap.get(pid);
              return `<a href="#${escapeHtml(pid)}">${escapeHtml(target?.title ?? pid)}</a> <span class="entity-id">${escapeHtml(pid)}</span>`;
            })
            .join(', ')
        : '<span class="muted">none</span>';

    const roleBadges: string[] = [];
    if (isBottleneck) roleBadges.push('<span class="role-badge role-bottleneck">BOTTLENECK</span>');
    if (isBlocked) roleBadges.push('<span class="role-badge role-blocked">BLOCKED</span>');
    const roleHtml = roleBadges.length > 0 ? roleBadges.join(' ') : '<span class="muted">—</span>';

    return `<tr>
              <td><a href="#${escapeHtml(entity.id)}">${escapeHtml(entity.title)}</a> <span class="entity-id">${escapeHtml(entity.id)}</span></td>
              <td><span class="state-badge state-${escapeHtml(state)}">${escapeHtml(state)}</span></td>
              <td>${prereqHtml}</td>
              <td>${clears} total (${direct} direct)</td>
              <td>${roleHtml}</td>
            </tr>`;
  });

  return `<figure>
        <div class="traj-figure-wrap">
          <svg class="traj-figure-svg" viewBox="0 0 ${svgW} ${svgH}" role="img" aria-labelledby="dep-path-title dep-path-desc" xmlns="http://www.w3.org/2000/svg">
            <title id="dep-path-title">Open work dependency path</title>
            <desc id="dep-path-desc">${escapeHtml(descSummary)}</desc>
            <defs>
              <marker id="dep-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569"/>
              </marker>
            </defs>
            ${edgeSvg}
            ${nodeSvg}
          </svg>
        </div>
        <figcaption>Arrows point from a prerequisite to the open item waiting on it${escapeHtml(svgTruncatedNote)}. Highlighted roles are labeled in text as well as color (BOTTLENECK, BLOCKED). The table below carries the complete text equivalent.</figcaption>
      </figure>
      <div class="table-wrap">
        <table data-trajectory-table="dependency-path">
          <thead>
            <tr>
              <th scope="col">Work item</th>
              <th scope="col">State</th>
              <th scope="col">Prerequisites (requires)</th>
              <th scope="col">Clears (open dependents)</th>
              <th scope="col">Role</th>
            </tr>
          </thead>
          <tbody>
            ${tableRows.join('\n            ')}
          </tbody>
        </table>
      </div>`;
}

function renderWorkLinkItem(
  link: SurfaceLink,
  goalTitles: ReadonlyMap<string, string>,
  partTitles: ReadonlyMap<string, string>,
  workTitles: ReadonlyMap<string, string>,
): string {
  const linkLabel = normalizeLabel(link.label);
  const why = link.why ? ` — ${escapeHtml(link.why)}` : '';
  const dataAttr = `${escapeHtml(link.from)} ${escapeHtml(link.relation)} ${escapeHtml(link.to)}`;
  if (link.relation === 'serves') {
    const title = goalTitles.get(link.to) ?? link.to;
    return `<li data-link="${dataAttr}"><a href="../polaris/index.html#${escapeHtml(link.to)}">${escapeHtml(title)}</a> <span class="entity-id">${escapeHtml(link.to)}</span> <span class="label ${linkLabel}">${linkLabel}</span>${why}</li>`;
  }
  if (link.relation === 'touches') {
    const title = partTitles.get(link.to) ?? link.to;
    return `<li data-link="${dataAttr}"><a href="../orrery/index.html#${escapeHtml(link.to)}">${escapeHtml(title)}</a> <span class="entity-id">${escapeHtml(link.to)}</span> <span class="label ${linkLabel}">${linkLabel}</span>${why}</li>`;
  }
  const title = workTitles.get(link.to) ?? link.to;
  return `<li data-link="${dataAttr}"><a href="#${escapeHtml(link.to)}">${escapeHtml(title)}</a> <span class="entity-id">${escapeHtml(link.to)}</span> <span class="label ${linkLabel}">${linkLabel}</span>${why}</li>`;
}

function renderOpenOrDeferredArticle(params: {
  readonly entity: SurfaceEntity;
  readonly sourceLocators: ReadonlyMap<string, string>;
  readonly servesLinks: readonly SurfaceLink[];
  readonly touchesLinks: readonly SurfaceLink[];
  readonly requiresLinks: readonly SurfaceLink[];
  readonly requiredByLinks: readonly SurfaceLink[];
  readonly goalTitles: ReadonlyMap<string, string>;
  readonly partTitles: ReadonlyMap<string, string>;
  readonly workTitles: ReadonlyMap<string, string>;
  readonly hasPolaris: boolean;
  readonly polarisObserved: boolean;
  readonly hasOrrery: boolean;
  readonly orreryObserved: boolean;
  readonly isBottleneck: boolean;
}): string {
  const { entity } = params;
  const label = normalizeLabel(entity.label);
  const state = factText(entity, 'state');
  const trackerState = factText(entity, 'trackerState');
  const reason = factText(entity, 'reason');
  const waitsOn = factText(entity, 'waitsOn');
  const opened = factText(entity, 'opened');
  const changed = factText(entity, 'changed');
  const inRevision = factText(entity, 'inRevision');
  const cost = factText(entity, 'cost');
  const verified = factText(entity, 'verified');

  const sourceList = (entity.sources ?? []).length > 0
    ? (entity.sources ?? [])
        .map((ref) => `<code>${escapeHtml(formatSourceRefDisplay(ref, params.sourceLocators))}</code>`)
        .join(', ')
    : '<span class="label unknown">unknown</span> (no source ref recorded)';

  let servesHtml: string;
  if (params.servesLinks.length > 0) {
    const items = params.servesLinks.map((l) =>
      renderWorkLinkItem(l, params.goalTitles, params.partTitles, params.workTitles),
    );
    servesHtml = renderFoldableLinkList(items, 'served goals');
  } else if (!params.hasPolaris) {
    servesHtml = '<p class="muted"><span class="label unknown">unknown</span> — Polaris data file not yet available.</p>';
  } else if (!params.polarisObserved) {
    servesHtml = '<p class="muted"><span class="label unknown">unknown</span> — Polaris had no read or partial sources.</p>';
  } else {
    servesHtml = '<p class="muted">No goal recorded.</p>';
  }

  let touchesHtml: string;
  if (params.touchesLinks.length > 0) {
    const items = params.touchesLinks.map((l) =>
      renderWorkLinkItem(l, params.goalTitles, params.partTitles, params.workTitles),
    );
    touchesHtml = renderFoldableLinkList(items, 'touched parts');
  } else if (!params.hasOrrery) {
    touchesHtml = '<p class="muted"><span class="label unknown">unknown</span> — Orrery data file not yet available.</p>';
  } else if (!params.orreryObserved) {
    touchesHtml = '<p class="muted"><span class="label unknown">unknown</span> — Orrery had no read or partial sources.</p>';
  } else {
    touchesHtml = '<p class="muted">No part recorded.</p>';
  }

  let requiresHtml: string;
  if (params.requiresLinks.length > 0) {
    const items = params.requiresLinks.map((l) =>
      renderWorkLinkItem(l, params.goalTitles, params.partTitles, params.workTitles),
    );
    requiresHtml = renderFoldableLinkList(items, 'prerequisite items');
  } else {
    requiresHtml = '<p class="muted">No prerequisites recorded.</p>';
  }

  let requiredByHtml: string;
  if (params.requiredByLinks.length > 0) {
    const items = params.requiredByLinks.map((l) => {
      const linkLabel = normalizeLabel(l.label);
      const dependentTitle = params.workTitles.get(l.from) ?? l.from;
      const dataAttr = `${escapeHtml(l.from)} ${escapeHtml(l.relation)} ${escapeHtml(l.to)}`;
      return `<li data-link="${dataAttr}"><a href="#${escapeHtml(l.from)}">${escapeHtml(dependentTitle)}</a> <span class="entity-id">${escapeHtml(l.from)}</span> <span class="label ${linkLabel}">${linkLabel}</span></li>`;
    });
    requiredByHtml = renderFoldableLinkList(items, 'dependent items');
  } else {
    requiredByHtml = '<p class="muted">No other recorded items require this work.</p>';
  }

  const bottleneckBadge = params.isBottleneck ? ' <span class="role-badge role-bottleneck">BOTTLENECK</span>' : '';
  const unknownNote =
    label === 'unknown' && entity.reason
      ? `<p class="muted">${escapeHtml(entity.reason)}</p>`
      : '';

  return `<article class="entity" id="${escapeHtml(entity.id)}" data-state="${escapeHtml(state)}">
        <div class="entity-header">
          <h3>${escapeHtml(entity.title)}</h3>
          <span class="entity-id">${escapeHtml(entity.id)}</span>
        </div>
        <div class="entity-meta-row">
          <span class="label ${label}">${label}</span>
          <span class="state-badge state-${escapeHtml(state)}">${escapeHtml(state)}</span>${bottleneckBadge}
          <span class="muted">tracker state: <code>${escapeHtml(trackerState)}</code></span>
        </div>
        ${unknownNote}
        <p><strong>Reason:</strong> ${renderFactOrUnknown(reason)}</p>
        <dl class="work-facts-dl">
          <div><dt>Waits on</dt><dd>${renderFactOrUnknown(waitsOn)}</dd></div>
          <div><dt>Opened</dt><dd>${renderFactOrUnknown(opened)}</dd></div>
          <div><dt>Changed</dt><dd>${renderFactOrUnknown(changed)}</dd></div>
          <div><dt>In pinned revision</dt><dd>${renderFactOrUnknown(inRevision)}</dd></div>
          <div><dt>Cost</dt><dd>${renderFactOrUnknown(cost)}</dd></div>
          <div><dt>Goal verification</dt><dd>${renderFactOrUnknown(verified)}</dd></div>
        </dl>
        <p class="muted"><strong>Sources:</strong> ${sourceList}</p>
        <div class="work-links-group">
          <h4>Serves</h4>
          ${servesHtml}
        </div>
        <div class="work-links-group">
          <h4>Touches</h4>
          ${touchesHtml}
        </div>
        <div class="work-links-group">
          <h4>Requires</h4>
          ${requiresHtml}
        </div>
        <div class="work-links-group">
          <h4>Required by</h4>
          ${requiredByHtml}
        </div>
      </article>`;
}

function renderClosedRow(params: {
  readonly entity: SurfaceEntity;
  readonly sourceLocators: ReadonlyMap<string, string>;
  readonly links: readonly SurfaceLink[];
  readonly goalTitles: ReadonlyMap<string, string>;
  readonly partTitles: ReadonlyMap<string, string>;
  readonly workTitles: ReadonlyMap<string, string>;
}): string {
  const { entity } = params;
  const label = normalizeLabel(entity.label);
  const trackerState = formatClosedTrackerState(factText(entity, 'trackerState'));
  const closedDate = factText(entity, 'closed');
  const inRevision = factText(entity, 'inRevision');
  const verified = factText(entity, 'verified');
  const sources = (entity.sources ?? [])
    .map((ref) => `<code>${escapeHtml(formatSourceRefDisplay(ref, params.sourceLocators))}</code>`)
    .join(', ');

  let linksHtml: string;
  if (params.links.length > 0) {
    const items = params.links.map((l) =>
      renderWorkLinkItem(l, params.goalTitles, params.partTitles, params.workTitles),
    );
    linksHtml = renderFoldableLinkList(items, 'observed links');
  } else {
    linksHtml = '<span class="muted">none</span>';
  }

  const unknownNote =
    label === 'unknown' && entity.reason
      ? `<div class="muted">${escapeHtml(entity.reason)}</div>`
      : '';

  // Note: NEVER label closed/merged rows with "done", "complete", or "verified" status wording.
  return `<tr id="${escapeHtml(entity.id)}" data-state="closed">
              <td><strong>${escapeHtml(entity.title)}</strong><div class="entity-id">${escapeHtml(entity.id)}</div><div><span class="label ${label}">${label}</span> ${sources}</div>${unknownNote}</td>
              <td><code>${escapeHtml(trackerState)}</code></td>
              <td>${renderFactOrUnknown(closedDate)}</td>
              <td>${renderFactOrUnknown(inRevision)}</td>
              <td>${renderFactOrUnknown(verified)}</td>
              <td>${linksHtml}</td>
            </tr>`;
}

function renderSourcesSection(trajectory: SurfaceRecord): string {
  const cov = trajectory.coverage;
  const totalDisplay = cov.total === null ? '<span class="label unknown">unknown</span>' : String(cov.total);
  const leftOutHtml =
    cov.leftOut && cov.leftOut.length > 0
      ? `<ul>${cov.leftOut
          .map((item) => `<li><strong>${escapeHtml(item.what)}:</strong> ${escapeHtml(item.why)}</li>`)
          .join('')}</ul>`
      : '<p class="muted">Nothing explicitly left out.</p>';

  const rows = trajectory.sources.map((src) => {
    const statusBadge =
      src.status === 'read'
        ? '<span class="label observed">observed</span> read'
        : `<span class="label unknown">unknown</span> ${escapeHtml(src.status)}`;
    const details: string[] = [];
    if (src.reason) details.push(src.reason);
    if (src.readAt) details.push(`read at ${src.readAt}`);
    if (src.sha256) details.push(`sha256 ${src.sha256.slice(0, 12)}`);
    return `<tr>
              <td><code>${escapeHtml(src.id)}</code></td>
              <td><code>${escapeHtml(src.locator)}</code></td>
              <td>${statusBadge}</td>
              <td>${escapeHtml(details.join(' · ') || '—')}</td>
            </tr>`;
  });

  return `<p><strong>Shown:</strong> ${cov.shown} · <strong>Total:</strong> ${totalDisplay} · <strong>Rule:</strong> ${escapeHtml(cov.rule)}</p>
      <h3>Left out</h3>
      ${leftOutHtml}
      <div class="table-wrap">
        <table data-trajectory-table="sources">
          <thead>
            <tr>
              <th scope="col">Source ID</th>
              <th scope="col">Locator</th>
              <th scope="col">Status</th>
              <th scope="col">Details</th>
            </tr>
          </thead>
          <tbody>
            ${rows.join('\n            ')}
          </tbody>
        </table>
      </div>`;
}

/** Render `<out>/trajectory/index.html` from `data/trajectory.json` and optional sibling data files. */
export function renderTrajectoryPage(outDir: string): TrajectoryPageResult | TrajectoryPageError {
  const outIntent = resolvePathIntent(path.resolve(outDir));
  if (!outIntent.resolved) {
    return { ok: false, error: `output directory cannot be resolved (${outIntent.reason}): ${outIntent.detail}` };
  }
  const outReal = outIntent.realPath;

  const captureRaw = readJsonFile(path.join(outReal, 'data', 'capture.json'));
  if (!captureRaw.ok) return captureRaw;
  const captureValidated = validateCaptureRecord(captureRaw.data);
  if (!captureValidated.ok) {
    return { ok: false, error: `capture.json invalid: ${captureValidated.errors.join('; ')}` };
  }
  const capture = captureValidated.value;

  const trajRaw = readJsonFile(path.join(outReal, 'data', 'trajectory.json'));
  if (!trajRaw.ok) return trajRaw;
  const trajValidated = validateSurfaceRecord(trajRaw.data, 'trajectory');
  if (!trajValidated.ok) {
    return { ok: false, error: `trajectory.json invalid: ${trajValidated.errors.join('; ')}` };
  }
  const trajectory = trajValidated.value;
  if (trajectory.revision !== capture.revision) {
    return {
      ok: false,
      error: `trajectory.json revision ${JSON.stringify(trajectory.revision)} does not match capture.revision ${JSON.stringify(capture.revision)}`,
    };
  }

  const goalsSurface = readOptionalSurface(outReal, 'polaris', capture.revision);
  const partsSurface = readOptionalSurface(outReal, 'orrery', capture.revision);
  const goalsObserved = hasReadSource(goalsSurface);
  const partsObserved = hasReadSource(partsSurface);

  const sourceLocators = new Map(trajectory.sources.map((s) => [s.id, s.locator]));
  const goalTitles = new Map((goalsSurface?.entities ?? []).map((g) => [g.id, g.title]));
  const partTitles = new Map((partsSurface?.entities ?? []).map((p) => [p.id, p.title]));
  const workTitles = new Map(trajectory.entities.map((w) => [w.id, w.title]));

  const openEntities: SurfaceEntity[] = [];
  const deferredEntities: SurfaceEntity[] = [];
  const closedEntities: SurfaceEntity[] = [];
  for (const entity of trajectory.entities) {
    const state = factText(entity, 'state');
    if (state === 'closed') closedEntities.push(entity);
    else if (state === 'deferred') deferredEntities.push(entity);
    else openEntities.push(entity);
  }
  const openEntityMap = new Map(openEntities.map((e) => [e.id, e]));

  const metrics = computeOpenDependencyMetrics(trajectory.entities, trajectory.links);
  const openRequiresLinks = trajectory.links.filter(
    (l) => l.relation === 'requires' && openEntityMap.has(l.from) && openEntityMap.has(l.to) && l.from !== l.to,
  );

  // Index outgoing and incoming links by work ID.
  const servesByWork = new Map<string, SurfaceLink[]>();
  const touchesByWork = new Map<string, SurfaceLink[]>();
  const requiresByWork = new Map<string, SurfaceLink[]>();
  const requiredByWork = new Map<string, SurfaceLink[]>();
  const allByWork = new Map<string, SurfaceLink[]>();
  for (const link of trajectory.links) {
    const all = allByWork.get(link.from) ?? [];
    all.push(link);
    allByWork.set(link.from, all);
    if (link.relation === 'serves') {
      const list = servesByWork.get(link.from) ?? [];
      list.push(link);
      servesByWork.set(link.from, list);
    } else if (link.relation === 'touches') {
      const list = touchesByWork.get(link.from) ?? [];
      list.push(link);
      touchesByWork.set(link.from, list);
    } else if (link.relation === 'requires') {
      const list = requiresByWork.get(link.from) ?? [];
      list.push(link);
      requiresByWork.set(link.from, list);
      const rev = requiredByWork.get(link.to) ?? [];
      rev.push(link);
      requiredByWork.set(link.to, rev);
    }
  }

  // 1. Headline
  const headlineLabel = normalizeLabel(trajectory.headline.label);
  const headlineReasonHtml =
    headlineLabel === 'unknown' && trajectory.headline.reason
      ? `<p class="muted">${escapeHtml(trajectory.headline.reason)}</p>`
      : '';

  // 2. Goals as destinations
  const destinationsHtml = renderDestinationsSection({
    goalsSurface,
    goalsObserved,
    openEntities,
    openEntityMap,
    trajectoryLinks: trajectory.links,
  });

  // 3. Dependency path
  const dependencyPathHtml = renderDependencyPathSection({
    openEntities,
    openEntityMap,
    openRequiresLinks,
    metrics,
  });

  // 4. Open work
  const openWorkHtml =
    openEntities.length > 0
      ? openEntities
          .map((entity) =>
            renderOpenOrDeferredArticle({
              entity,
              sourceLocators,
              servesLinks: servesByWork.get(entity.id) ?? [],
              touchesLinks: touchesByWork.get(entity.id) ?? [],
              requiresLinks: requiresByWork.get(entity.id) ?? [],
              requiredByLinks: requiredByWork.get(entity.id) ?? [],
              goalTitles,
              partTitles,
              workTitles,
              hasPolaris: goalsSurface !== null,
              polarisObserved: goalsObserved,
              hasOrrery: partsSurface !== null,
              orreryObserved: partsObserved,
              isBottleneck: entity.id === metrics.topBottleneckId,
            }),
          )
          .join('\n      ')
      : '<p class="muted">No open work items recorded.</p>';

  // 5. Deferred work
  const deferredWorkHtml =
    deferredEntities.length > 0
      ? deferredEntities
          .map((entity) =>
            renderOpenOrDeferredArticle({
              entity,
              sourceLocators,
              servesLinks: servesByWork.get(entity.id) ?? [],
              touchesLinks: touchesByWork.get(entity.id) ?? [],
              requiresLinks: requiresByWork.get(entity.id) ?? [],
              requiredByLinks: requiredByWork.get(entity.id) ?? [],
              goalTitles,
              partTitles,
              workTitles,
              hasPolaris: goalsSurface !== null,
              polarisObserved: goalsObserved,
              hasOrrery: partsSurface !== null,
              orreryObserved: partsObserved,
              isBottleneck: false,
            }),
          )
          .join('\n      ')
      : '<p class="muted">No deferred work items recorded.</p>';

  // 6. Closed work (exact 1 <tr> per closed item, outside closed <details>)
  const closedWorkHtml =
    closedEntities.length > 0
      ? `<div class="table-wrap">
        <table data-trajectory-table="closed-work">
          <thead>
            <tr>
              <th scope="col">Work item</th>
              <th scope="col">Tracker state</th>
              <th scope="col">Closed</th>
              <th scope="col">In pinned revision</th>
              <th scope="col">Goal verification</th>
              <th scope="col">Observed links</th>
            </tr>
          </thead>
          <tbody>
            ${closedEntities
              .map((entity) =>
                renderClosedRow({
                  entity,
                  sourceLocators,
                  links: allByWork.get(entity.id) ?? [],
                  goalTitles,
                  partTitles,
                  workTitles,
                }),
              )
              .join('\n            ')}
          </tbody>
        </table>
      </div>`
      : '<p class="muted">No recently closed work items recorded in this window.</p>';

  // 7. Recent changes
  const closedInRevYes = closedEntities.filter((e) => factText(e, 'inRevision') === 'yes').length;
  const closedInRevNo = closedEntities.filter((e) => factText(e, 'inRevision') === 'no').length;
  const closedInRevUnknown = closedEntities.length - closedInRevYes - closedInRevNo;
  const anyGoalEvidence = closedEntities.some((e) => factText(e, 'verified') !== 'unknown');
  const recentChangesHtml =
    closedEntities.length > 0
      ? `<p>Recorded <strong>${closedEntities.length}</strong> recently closed item(s): <strong>${closedInRevYes}</strong> in the pinned revision, <strong>${closedInRevNo}</strong> outside the pinned revision, <strong>${closedInRevUnknown}</strong> with unknown revision ancestry.</p>
      <p><strong>Goal-achievement evidence:</strong> ${
        anyGoalEvidence
          ? 'See individual closed rows above.'
          : '<span class="label unknown">unknown</span> — Closing or merging work describes activity and does not establish that a goal was met.'
      }</p>`
      : '<p class="muted">No recently closed items recorded in this capture window. Goal-achievement evidence: <span class="label unknown">unknown</span>.</p>';

  // 8. Open work serving no recorded goal
  let unlinkedOpenHtml: string;
  if (goalsSurface === null) {
    unlinkedOpenHtml = '<p><span class="label unknown">unknown</span> — Polaris data file is not available, so unlinked open work cannot be determined.</p>';
  } else if (!goalsObserved) {
    unlinkedOpenHtml = '<p><span class="label unknown">unknown</span> — Polaris had no read or partial sources, so unlinked open work cannot be determined.</p>';
  } else {
    const activeGoalIds = new Set(goalsSurface.entities.filter(isActiveGoal).map((g) => g.id));
    const unlinked = openEntities.filter((work) => {
      const serves = servesByWork.get(work.id) ?? [];
      return !serves.some((link) => activeGoalIds.has(link.to));
    });
    if (unlinked.length === 0) {
      unlinkedOpenHtml = '<p class="muted">Every recorded open work item links to at least one active goal.</p>';
    } else {
      const items = unlinked.map((work) => {
        const state = factText(work, 'state');
        return `<li><a href="#${escapeHtml(work.id)}">${escapeHtml(work.title)}</a> <span class="entity-id">${escapeHtml(work.id)}</span> <span class="state-badge state-${escapeHtml(state)}">${escapeHtml(state)}</span></li>`;
      });
      unlinkedOpenHtml = renderFoldableLinkList(items, 'open work items serving no recorded goal');
    }
  }

  // 9. Disagreements, Unknowns, and Source coverage
  const disagreementsHtml =
    trajectory.disagreements.length > 0
      ? `<ul>${trajectory.disagreements
          .map(
            (d) =>
              `<li>${escapeHtml(d.text)} <span class="muted">(${d.sources.map((s) => `<code>${escapeHtml(s)}</code>`).join(', ')})</span></li>`,
          )
          .join('')}</ul>`
      : '<p class="muted">No source disagreements recorded.</p>';

  const unknownsHtml =
    trajectory.unknowns.length > 0
      ? `<ul>${trajectory.unknowns
          .map(
            (u) =>
              `<li><strong>${escapeHtml(u.question)}</strong> <span class="label unknown">unknown</span> — ${escapeHtml(u.reason)}</li>`,
          )
          .join('')}</ul>`
      : '<p class="muted">No explicit unknowns recorded.</p>';

  const bodyHtml = `    <section class="headline-panel" data-trajectory-section="headline" aria-labelledby="trajectory-heading">
      <h1 id="trajectory-heading">${escapeHtml(capture.project.name)} — Trajectory</h1>
      <p class="headline-question">Where is this project heading, what is in the way, and what depends on the next choice?</p>
      <p class="headline-answer" data-headline>${escapeHtml(trajectory.headline.text)} <span class="label ${headlineLabel}">${headlineLabel}</span></p>
      ${headlineReasonHtml}
    </section>

    <section data-trajectory-section="destinations" aria-labelledby="destinations-heading">
      <h2 id="destinations-heading">Goals as destinations</h2>
      ${destinationsHtml}
    </section>

    <section data-trajectory-section="dependency-path" aria-labelledby="dep-path-heading">
      <h2 id="dep-path-heading">Dependency path</h2>
      ${dependencyPathHtml}
    </section>

    <section data-trajectory-section="open-work" aria-labelledby="open-work-heading">
      <h2 id="open-work-heading">Open work (${openEntities.length})</h2>
      ${openWorkHtml}
    </section>

    <section class="traj-deferred-section" data-trajectory-section="deferred-work" aria-labelledby="deferred-work-heading">
      <h2 id="deferred-work-heading">Deferred work (${deferredEntities.length})</h2>
      <p class="muted">Deferred items are listed apart from open work and excluded from open-work gap totals.</p>
      ${deferredWorkHtml}
    </section>

    <section data-trajectory-section="closed-work" aria-labelledby="closed-work-heading">
      <h2 id="closed-work-heading">Closed work (${closedEntities.length})</h2>
      <p class="muted">Closed and merged states describe tracker activity, never goal achievement. Closed items carry observed links only.</p>
      ${closedWorkHtml}
    </section>

    <section data-trajectory-section="recent-changes" aria-labelledby="recent-changes-heading">
      <h2 id="recent-changes-heading">Recent changes</h2>
      ${recentChangesHtml}
    </section>

    <section data-trajectory-section="unlinked-open" aria-labelledby="unlinked-open-heading">
      <h2 id="unlinked-open-heading">Open work serving no recorded goal</h2>
      ${unlinkedOpenHtml}
    </section>

    <section data-trajectory-section="disagreements" aria-labelledby="disagreements-heading">
      <h2 id="disagreements-heading">Disagreements</h2>
      ${disagreementsHtml}
    </section>

    <section data-trajectory-section="unknowns" aria-labelledby="unknowns-heading">
      <h2 id="unknowns-heading">What this page does not know</h2>
      ${unknownsHtml}
    </section>

    <section data-trajectory-section="sources" aria-labelledby="sources-heading">
      <h2 id="sources-heading">Source coverage</h2>
      ${renderSourcesSection(trajectory)}
    </section>`;

  const html = renderPageShell({
    capture,
    page: 'trajectory',
    title: `${capture.project.name} — Trajectory`,
    assetPrefix: '..',
    bodyHtml,
    extraHeadHtml: TRAJECTORY_PAGE_STYLE,
  });

  const pagePath = path.join(outReal, 'trajectory', 'index.html');
  writeFileAtomic(pagePath, html);

  return {
    ok: true,
    outDir: outReal,
    pagePath,
    openRendered: openEntities.length,
    deferredRendered: deferredEntities.length,
    closedRendered: closedEntities.length,
    topBottleneckId: metrics.topBottleneckId,
  };
}
