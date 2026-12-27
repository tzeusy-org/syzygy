// `syzygy site trajectory page`: renders `<out>/trajectory/index.html` from `data/trajectory.json`
// plus optional `data/polaris.json` and `data/orrery.json` siblings.
// Zero network loads; accessible inline SVG dependency path + text-equivalent table;
// never labels closed/merged items as "done", "complete", or "verified".
import * as path from 'node:path';
import { detectSiteCompanions, renderInteractiveCompanionBanner } from './companions.js';
import {
  assessTrajectoryOpenWorkEvidence,
  hasReadSource,
  isActiveGoal,
  loadValidatedSiteCapture,
  writeSiteFileAtomic,
  type SurfaceEntity,
  type SurfaceLink,
  type SurfaceRecord,
} from './contract.js';
import {
  factString,
  formatSiblingUnavailableReason,
  formatSourceRefDisplay,
  normalizeLabel,
  readSiblingSurface,
  readTypedSurfaceRecord,
  renderDisagreementsSection,
  renderFigureWrap,
  renderFoldableLinkList,
  renderLinkListItem,
  renderSourcesSection,
  renderTableWrap,
  renderUnknownsSection,
  truncateSvgText,
} from './page-shared.js';
import { screenCaptureMetadata, screenSurfaceRecord } from './screen.js';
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
  readonly exitCode?: 1 | 2;
  readonly error: string;
}

const MAX_SVG_NODES = 16;
const MAX_SVG_DEP_EDGES = 48;
const MAX_DEP_COLS = 4;
const MAX_OUTER_GUTTER_TRACKS_PER_DIR = 2;
const MAX_LINK_TITLE_LEN = 160;
const FORBIDDEN_CLOSED_STATUS_RE = /\b(?:done|complete|completed|verified)\b/iu;

const TRAJECTORY_PAGE_STYLE = `<style>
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
  background: #f1f5f9;
  color: #334155;
  border-color: #64748b;
}
.state-badge.state-review {
  background: #eef2ff;
  color: #3730a3;
  border-color: #4f46e5;
}
.state-badge.state-deferred {
  background: #f1f5f9;
  color: #475569;
  border-style: dashed;
}
.state-badge.state-unknown {
  background: #fef3c7;
  color: #78350f;
  border-color: #92400e;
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
</style>`;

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

function renderDestinationsSection(params: {
  readonly goalsSurface: SurfaceRecord | null;
  readonly goalsObserved: boolean;
  readonly goalsUnavailableReason: string | null;
  readonly openWorkObserved: boolean;
  readonly openWorkUnavailableReason: string | null;
  readonly openEntityMap: ReadonlyMap<string, SurfaceEntity>;
  readonly trajectoryLinks: readonly SurfaceLink[];
}): string {
  const {
    goalsSurface,
    goalsObserved,
    goalsUnavailableReason,
    openWorkObserved,
    openWorkUnavailableReason,
    openEntityMap,
    trajectoryLinks,
  } = params;
  if (!goalsObserved || goalsSurface === null) {
    const reason = goalsUnavailableReason ?? 'Polaris had no read or partial sources.';
    return `<p><span class="label unknown">unknown</span> — ${escapeHtml(reason)} Goal destinations are unknown.</p>`;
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

  const openWorkReason = openWorkUnavailableReason ?? 'No open-work tracker was read.';
  const cards = activeGoals.map((goal) => {
    const serving = servingOpenByGoal.get(goal.id) ?? [];
    let body: string;
    if (!openWorkObserved) {
      body = `<p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(openWorkReason)} Open work serving this goal is unknown.</p>`;
    } else if (serving.length === 0) {
      body = '<p class="muted">No open work serving this goal.</p>';
    } else {
      const items = serving.map(({ work, link }) => {
        const state = factString(work, 'state', 'unknown');
        const linkLabel = normalizeLabel(link.label);
        const why = link.why ? ` — ${escapeHtml(link.why)}` : '';
        return `<li><a href="#${escapeHtml(work.id)}">${escapeHtml(truncateSvgText(work.title, MAX_LINK_TITLE_LEN))}</a> <span class="entity-id">${escapeHtml(work.id)}</span> <span class="state-badge state-${escapeHtml(state)}">${escapeHtml(state)}</span> <span class="label ${linkLabel}">${linkLabel}</span>${why}</li>`;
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

/**
 * Select up to `MAX_SVG_NODES` open work items by prioritizing complete prerequisite->dependent
 * edges (highest bottleneck reach first) so disjoint blocking pairs always retain visible edges.
 */
function selectDependencyGraphNodes(
  sortedOpen: readonly SurfaceEntity[],
  openEntityMap: ReadonlyMap<string, SurfaceEntity>,
  openRequiresLinks: readonly SurfaceLink[],
  metrics: OpenDependencyMetrics,
): {
  readonly svgNodes: readonly SurfaceEntity[];
  readonly svgEdges: readonly SurfaceLink[];
  readonly totalCandidateNodes: number;
  readonly totalOpenEdges: number;
  readonly omittedNodes: number;
  readonly omittedEdges: number;
  readonly edgesCapped: boolean;
} {
  if (openRequiresLinks.length === 0) {
    const svgNodes = sortedOpen.slice(0, MAX_SVG_NODES);
    return {
      svgNodes,
      svgEdges: [],
      totalCandidateNodes: sortedOpen.length,
      totalOpenEdges: 0,
      omittedNodes: sortedOpen.length - svgNodes.length,
      omittedEdges: 0,
      edgesCapped: false,
    };
  }

  const participatingIds = new Set<string>();
  for (const link of openRequiresLinks) {
    participatingIds.add(link.from);
    participatingIds.add(link.to);
  }
  const totalCandidateNodes = participatingIds.size;

  // Order edges by prerequisite bottleneck reach desc, dependent reach desc, then deterministic IDs.
  const orderedEdges = [...openRequiresLinks].sort((a, b) => {
    const toClearsDiff = (metrics.clearsCount.get(b.to) ?? 0) - (metrics.clearsCount.get(a.to) ?? 0);
    if (toClearsDiff !== 0) return toClearsDiff;
    const fromClearsDiff = (metrics.clearsCount.get(b.from) ?? 0) - (metrics.clearsCount.get(a.from) ?? 0);
    if (fromClearsDiff !== 0) return fromClearsDiff;
    if (a.to !== b.to) return a.to < b.to ? -1 : 1;
    return a.from < b.from ? -1 : a.from > b.from ? 1 : 0;
  });

  const selectedIds = new Set<string>();
  for (const edge of orderedEdges) {
    const need = (selectedIds.has(edge.to) ? 0 : 1) + (selectedIds.has(edge.from) ? 0 : 1);
    if (selectedIds.size + need > MAX_SVG_NODES) continue;
    selectedIds.add(edge.to);
    selectedIds.add(edge.from);
    if (selectedIds.size >= MAX_SVG_NODES) break;
  }

  // Order selected nodes consistently with sortedOpen.
  const svgNodes: SurfaceEntity[] = [];
  for (const entity of sortedOpen) {
    if (selectedIds.has(entity.id)) svgNodes.push(entity);
  }
  // Fallback if somehow every single edge couldn't fit (should not occur for MAX_SVG_NODES >= 2).
  if (svgNodes.length === 0) {
    for (const id of participatingIds) {
      const entity = openEntityMap.get(id);
      if (entity !== undefined && svgNodes.length < MAX_SVG_NODES) {
        svgNodes.push(entity);
        selectedIds.add(id);
      }
    }
  }

  const candidateEdges = orderedEdges.filter((l) => selectedIds.has(l.from) && selectedIds.has(l.to));
  let svgEdges: SurfaceLink[];
  if (candidateEdges.length <= MAX_SVG_DEP_EDGES) {
    svgEdges = candidateEdges;
  } else {
    // Pass 1: guarantee at least 1 incident edge for every selected node that has an edge within
    // the selected node set, so independent blocking pairs alongside a dense clique never appear stranded.
    const pickedIndices = new Set<number>();
    const coveredNodes = new Set<string>();
    for (let i = 0; i < candidateEdges.length && pickedIndices.size < MAX_SVG_DEP_EDGES; i += 1) {
      const edge = candidateEdges[i]!;
      if (!coveredNodes.has(edge.from) || !coveredNodes.has(edge.to)) {
        pickedIndices.add(i);
        coveredNodes.add(edge.from);
        coveredNodes.add(edge.to);
      }
    }
    // Pass 2: fill remaining edge capacity up to MAX_SVG_DEP_EDGES in deterministic bottleneck order.
    for (let i = 0; i < candidateEdges.length && pickedIndices.size < MAX_SVG_DEP_EDGES; i += 1) {
      if (!pickedIndices.has(i)) {
        pickedIndices.add(i);
      }
    }
    svgEdges = [...pickedIndices].sort((a, b) => a - b).map((idx) => candidateEdges[idx]!);
  }
  const edgesCapped = candidateEdges.length > MAX_SVG_DEP_EDGES;
  return {
    svgNodes,
    svgEdges,
    totalCandidateNodes,
    totalOpenEdges: openRequiresLinks.length,
    omittedNodes: Math.max(0, totalCandidateNodes - svgNodes.length),
    omittedEdges: Math.max(0, openRequiresLinks.length - svgEdges.length),
    edgesCapped,
  };
}

function renderDependencyPathSection(params: {
  readonly openWorkObserved: boolean;
  readonly openWorkUnavailableReason: string | null;
  readonly openEntities: readonly SurfaceEntity[];
  readonly openEntityMap: ReadonlyMap<string, SurfaceEntity>;
  readonly openRequiresLinks: readonly SurfaceLink[];
  readonly metrics: OpenDependencyMetrics;
}): string {
  const { openWorkObserved, openWorkUnavailableReason, openEntities, openEntityMap, openRequiresLinks, metrics } = params;
  const openWorkReason = openWorkUnavailableReason ?? 'No open-work tracker was read.';

  if (!openWorkObserved && openEntities.length === 0) {
    const svgHtml = `<svg class="figure-svg-empty" viewBox="0 0 640 110" role="img" aria-labelledby="dep-path-title dep-path-desc" xmlns="http://www.w3.org/2000/svg">
            <title id="dep-path-title">Open work dependency path</title>
            <desc id="dep-path-desc">Open work dependency path is unknown: ${escapeHtml(openWorkReason)}</desc>
            <rect x="12" y="16" width="616" height="78" rx="6" fill="#fef3c7" stroke="#92400e" stroke-dasharray="4 3"/>
            <text x="320" y="60" text-anchor="middle" font-size="14" font-family="ui-sans-serif, system-ui, sans-serif" fill="#78350f">${escapeHtml(truncateSvgText(`Open work and dependencies are unknown: ${openWorkReason}`, 84))}</text>
          </svg>`;
    const tableHtml = `<table data-trajectory-table="dependency-path">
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
            <tr><td colspan="5"><span class="label unknown">unknown</span> — ${escapeHtml(openWorkReason)} Open work and blocking dependencies are unknown.</td></tr>
          </tbody>
        </table>`;
    return `<figure>
        ${renderFigureWrap(svgHtml, 'Open work dependency path diagram')}
        <figcaption><span class="label unknown">unknown</span> — ${escapeHtml(openWorkReason)} Open work and blocking dependencies could not be observed completely.</figcaption>
      </figure>
      ${renderTableWrap(tableHtml, 'Open work dependency path table')}`;
  }

  if (openEntities.length === 0) {
    const svgHtml = `<svg class="figure-svg-empty" viewBox="0 0 640 110" role="img" aria-labelledby="dep-path-title dep-path-desc" xmlns="http://www.w3.org/2000/svg">
            <title id="dep-path-title">Open work dependency path</title>
            <desc id="dep-path-desc">No open work items are recorded in this capture.</desc>
            <rect x="12" y="16" width="616" height="78" rx="6" fill="#f8fafc" stroke="#94a3b8" stroke-dasharray="4 3"/>
            <text x="320" y="60" text-anchor="middle" font-size="14" font-family="ui-sans-serif, system-ui, sans-serif" fill="#475569">No open work items recorded.</text>
          </svg>`;
    const tableHtml = `<table data-trajectory-table="dependency-path">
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
        </table>`;
    return `<figure>
        ${renderFigureWrap(svgHtml, 'Open work dependency path diagram')}
        <figcaption>No open work items exist to plot on the dependency path.</figcaption>
      </figure>
      ${renderTableWrap(tableHtml, 'Open work dependency path table')}`;
  }

  // Sort open items for consistent display: bottleneck first, then highest clearsCount, then blocked, then id.
  const sortedOpen = [...openEntities].sort((a, b) => {
    if (a.id === metrics.topBottleneckId) return -1;
    if (b.id === metrics.topBottleneckId) return 1;
    const clearsDiff = (metrics.clearsCount.get(b.id) ?? 0) - (metrics.clearsCount.get(a.id) ?? 0);
    if (clearsDiff !== 0) return clearsDiff;
    const aBlocked = factString(a, 'state', 'unknown') === 'blocked' ? 1 : 0;
    const bBlocked = factString(b, 'state', 'unknown') === 'blocked' ? 1 : 0;
    if (bBlocked !== aBlocked) return bBlocked - aBlocked;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const selection = selectDependencyGraphNodes(sortedOpen, openEntityMap, openRequiresLinks, metrics);
  const { svgNodes, svgEdges, totalCandidateNodes, totalOpenEdges, omittedNodes, omittedEdges, edgesCapped } = selection;
  const svgTruncatedNote =
    omittedNodes > 0 || omittedEdges > 0
      ? ` (showing ${svgNodes.length} of ${totalCandidateNodes}; ${omittedNodes} node(s) and ${omittedEdges} edge(s) omitted)`
      : '';
  const edgeCapDisclosure = edgesCapped
    ? ` Showing ${svgEdges.length} of ${totalOpenEdges} dependency edges in diagram; complete dependency graph is in the table below.`
    : '';

  // Compute cycle-safe topological columns (layer 0 = prerequisites with no open prereqs in svgNodes).
  const layerOf = new Map<string, number>();
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const node of svgNodes) {
    inDegree.set(node.id, 0);
    adj.set(node.id, []);
  }
  for (const edge of svgEdges) {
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
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head]!;
    head += 1;
    const curLayer = layerOf.get(cur) ?? 0;
    for (const next of adj.get(cur) ?? []) {
      layerOf.set(next, Math.max(layerOf.get(next) ?? 0, curLayer + 1));
      const rem = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, rem);
      if (rem === 0) queue.push(next);
    }
  }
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

  // Wrap topological columns into horizontal bands of at most MAX_DEP_COLS (4) so viewBox width stays <= 920px
  // and 11px SVG text remains readable even on 16-item linear dependency chains.
  const boxW = 184;
  const boxH = 66;
  const gapX = 34;
  const gapY = 20;
  const padX = 20;
  const padY = 32;
  const bandGapY = 44;
  const colsPerBand = Math.min(MAX_DEP_COLS, Math.max(1, colIndices.length));

  const bandCount = Math.max(1, Math.ceil(colIndices.length / MAX_DEP_COLS));
  const bandTops: number[] = [];
  const bandBottoms: number[] = [];
  let cursorY = padY;
  for (let b = 0; b < bandCount; b += 1) {
    const startCol = b * MAX_DEP_COLS;
    const endCol = Math.min(colIndices.length, startCol + MAX_DEP_COLS);
    let bandRows = 1;
    for (let ci = startCol; ci < endCol; ci += 1) {
      bandRows = Math.max(bandRows, columns.get(colIndices[ci]!)!.length);
    }
    const bandH = bandRows * boxH + Math.max(0, bandRows - 1) * gapY;
    bandTops.push(cursorY);
    bandBottoms.push(cursorY + bandH);
    cursorY += bandH + bandGapY;
  }
  const svgH = Math.max(150, (bandBottoms[bandBottoms.length - 1] ?? padY + boxH) + padY);

  const pos = new Map<string, { readonly x: number; readonly y: number; readonly band: number; readonly col: number }>();
  colIndices.forEach((colIdx, ci) => {
    const band = Math.floor(ci / MAX_DEP_COLS);
    const localCol = ci % MAX_DEP_COLS;
    const colNodes = columns.get(colIdx)!;
    const bandTop = bandTops[band]!;
    colNodes.forEach((node, ri) => {
      pos.set(node.id, {
        x: padX + localCol * (boxW + gapX),
        y: bandTop + ri * (boxH + gapY),
        band,
        col: colIdx,
      });
    });
  });

  // Track max right coordinate used by outer cycle gutters so viewBox always pads around them cleanly,
  // while capping per-column outer lane tracks to <= 4 (2 downward + 2 upward) so viewBox width stays <= 960.
  const baseRight = padX + colsPerBand * boxW + Math.max(0, colsPerBand - 1) * gapX;
  let maxGutterX = baseRight;
  const sameColDownByCol = new Map<number, number>();
  const sameColUpByCol = new Map<number, number>();
  let backEdgeIdx = 0;

  const edgeSvg = svgEdges
    .map((edge) => {
      const prereqPos = pos.get(edge.to);
      const depPos = pos.get(edge.from);
      if (prereqPos === undefined || depPos === undefined) return '';
      const x1 = prereqPos.x + boxW;
      const y1 = prereqPos.y + boxH / 2;
      const x2 = depPos.x;
      const y2 = depPos.y + boxH / 2;

      if (depPos.band === prereqPos.band && depPos.col === prereqPos.col) {
        // Same-column edge (e.g. 2-node or dense dependency cycle placed in the same column):
        // route strictly outside node boxes via bounded right outer gutter tracks (+28/+36 down, +44/+52 up).
        const isDownward = depPos.y >= prereqPos.y;
        const portOffsetY = isDownward ? -8 : 8;
        const startY = prereqPos.y + boxH / 2 + portOffsetY;
        const endY = depPos.y + boxH / 2 + portOffsetY;
        const colKey = prereqPos.col;
        const dirCount = isDownward ? (sameColDownByCol.get(colKey) ?? 0) : (sameColUpByCol.get(colKey) ?? 0);
        const track = dirCount % MAX_OUTER_GUTTER_TRACKS_PER_DIR;
        const laneOffset = isDownward ? 28 + track * 8 : 44 + track * 8;
        if (isDownward) sameColDownByCol.set(colKey, dirCount + 1);
        else sameColUpByCol.set(colKey, dirCount + 1);
        const gutterX = prereqPos.x + boxW + laneOffset;
        if (gutterX > maxGutterX) maxGutterX = gutterX;
        return `<path data-dep-edge="${escapeHtml(edge.from)}->${escapeHtml(edge.to)}" d="M ${x1} ${startY} L ${gutterX} ${startY} L ${gutterX} ${endY} L ${x1} ${endY}" fill="none" stroke="#92400e" stroke-width="1.75" stroke-dasharray="4 3" marker-end="url(#dep-arrow-cycle)"/>`;
      }

      if (depPos.band > prereqPos.band) {
        // Wrapped forward edge across bands: clean orthogonal elbow through the inter-band gutter.
        const gutterY = bandBottoms[prereqPos.band]! + Math.round(bandGapY / 2);
        const turnRightX = x1 + 14;
        if (turnRightX > maxGutterX) maxGutterX = turnRightX;
        const turnLeftX = Math.max(8, x2 - 14);
        return `<path data-dep-edge="${escapeHtml(edge.from)}->${escapeHtml(edge.to)}" d="M ${x1} ${y1} L ${turnRightX} ${y1} L ${turnRightX} ${gutterY} L ${turnLeftX} ${gutterY} L ${turnLeftX} ${y2} L ${x2} ${y2}" fill="none" stroke="#475569" stroke-width="1.75" marker-end="url(#dep-arrow)"/>`;
      }

      if (depPos.band < prereqPos.band || depPos.col < prereqPos.col) {
        // Back-edge across columns or bands: route strictly through empty inter-column and top/inter-band gutters.
        const offset = (backEdgeIdx % 3) * 4;
        backEdgeIdx += 1;
        const rightStubX = x1 + 14 + offset;
        if (rightStubX > maxGutterX) maxGutterX = rightStubX;
        const leftStubX = Math.max(8, x2 - 14 - offset);
        const gutterY = Math.max(10, bandTops[depPos.band]! - 14 - offset);
        return `<path data-dep-edge="${escapeHtml(edge.from)}->${escapeHtml(edge.to)}" d="M ${x1} ${y1} L ${rightStubX} ${y1} L ${rightStubX} ${gutterY} L ${leftStubX} ${gutterY} L ${leftStubX} ${y2} L ${x2} ${y2}" fill="none" stroke="#92400e" stroke-width="1.75" stroke-dasharray="4 3" marker-end="url(#dep-arrow-cycle)"/>`;
      }

      const midX = (x1 + x2) / 2;
      return `<path data-dep-edge="${escapeHtml(edge.from)}->${escapeHtml(edge.to)}" d="M ${x1} ${y1} C ${midX} ${y1} ${midX} ${y2} ${x2} ${y2}" fill="none" stroke="#475569" stroke-width="1.75" marker-end="url(#dep-arrow)"/>`;
    })
    .join('\n          ');

  const svgW = Math.max(540, maxGutterX + padX);

  const nodeSvg = svgNodes
    .map((node) => {
      const p = pos.get(node.id)!;
      const state = factString(node, 'state', 'unknown');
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
      ? `Open dependency graph showing ${svgNodes.length} work item(s) and ${svgEdges.length} prerequisite edge(s)${svgTruncatedNote}.${edgeCapDisclosure}${metrics.topBottleneckId !== null ? ` Top bottleneck: ${metrics.topBottleneckId}.` : ''}`
      : `Showing ${svgNodes.length} open work item(s)${svgTruncatedNote}; no recorded open blocking dependencies.`;

  const tableRows = sortedOpen.map((entity) => {
    const state = factString(entity, 'state', 'unknown');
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
              const labelTitle = truncateSvgText(target?.title ?? pid, MAX_LINK_TITLE_LEN);
              return `<a href="#${escapeHtml(pid)}">${escapeHtml(labelTitle)}</a> <span class="entity-id">${escapeHtml(pid)}</span>`;
            })
            .join(', ')
        : '<span class="muted">none</span>';

    const roleBadges: string[] = [];
    if (isBottleneck) roleBadges.push('<span class="role-badge role-bottleneck">BOTTLENECK</span>');
    if (isBlocked) roleBadges.push('<span class="role-badge role-blocked">BLOCKED</span>');
    const roleHtml = roleBadges.length > 0 ? roleBadges.join(' ') : '<span class="muted">—</span>';

    return `<tr>
              <td><a href="#${escapeHtml(entity.id)}">${escapeHtml(truncateSvgText(entity.title, MAX_LINK_TITLE_LEN))}</a> <span class="entity-id">${escapeHtml(entity.id)}</span></td>
              <td><span class="state-badge state-${escapeHtml(state)}">${escapeHtml(state)}</span></td>
              <td>${prereqHtml}</td>
              <td>${clears} total (${direct} direct)</td>
              <td>${roleHtml}</td>
            </tr>`;
  });

  const minWidthPx = Math.min(svgW, 920);
  const svgHtml = `<svg class="figure-svg" style="min-width: ${minWidthPx}px" viewBox="0 0 ${svgW} ${svgH}" role="img" aria-labelledby="dep-path-title dep-path-desc" xmlns="http://www.w3.org/2000/svg">
            <title id="dep-path-title">Open work dependency path</title>
            <desc id="dep-path-desc">${escapeHtml(descSummary)}</desc>
            <defs>
              <marker id="dep-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569"/>
              </marker>
              <marker id="dep-arrow-cycle" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#92400e"/>
              </marker>
            </defs>
            ${edgeSvg}
            ${nodeSvg}
          </svg>`;

  const tableHtml = `<table data-trajectory-table="dependency-path">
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
        </table>`;

  const incompleteCaptionNote = !openWorkObserved ? ` Note: ${openWorkReason}` : '';
  return `<figure>
        ${renderFigureWrap(svgHtml, 'Open work dependency path diagram')}
        <figcaption>Arrows point from a prerequisite to the open item waiting on it${escapeHtml(svgTruncatedNote)}.${escapeHtml(edgeCapDisclosure)} Highlighted roles are labeled in text as well as color (BOTTLENECK, BLOCKED). The table below carries the complete text equivalent.${escapeHtml(incompleteCaptionNote)}</figcaption>
      </figure>
      ${renderTableWrap(tableHtml, 'Open work dependency path table')}`;
}

function renderWorkLinkItem(
  link: SurfaceLink,
  goalTitles: ReadonlyMap<string, string>,
  partTitles: ReadonlyMap<string, string>,
  workTitles: ReadonlyMap<string, string>,
): string {
  if (link.relation === 'serves') {
    return renderLinkListItem({
      from: link.from,
      relation: link.relation,
      to: link.to,
      href: `../polaris/index.html#${link.to}`,
      title: goalTitles.get(link.to) ?? link.to,
      targetId: link.to,
      label: link.label,
      why: link.why,
    });
  }
  if (link.relation === 'touches') {
    return renderLinkListItem({
      from: link.from,
      relation: link.relation,
      to: link.to,
      href: `../orrery/index.html#${link.to}`,
      title: partTitles.get(link.to) ?? link.to,
      targetId: link.to,
      label: link.label,
      why: link.why,
    });
  }
  return renderLinkListItem({
    from: link.from,
    relation: link.relation,
    to: link.to,
    href: `#${link.to}`,
    title: workTitles.get(link.to) ?? link.to,
    targetId: link.to,
    label: link.label,
    why: link.why,
  });
}

function renderRequiredByItem(link: SurfaceLink, workTitles: ReadonlyMap<string, string>): string {
  return renderLinkListItem({
    from: link.from,
    relation: link.relation,
    to: link.to,
    href: `#${link.from}`,
    title: workTitles.get(link.from) ?? link.from,
    targetId: link.from,
    label: link.label,
  });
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
  readonly polarisObserved: boolean;
  readonly polarisUnavailableReason: string | null;
  readonly orreryObserved: boolean;
  readonly orreryUnavailableReason: string | null;
  readonly isBottleneck: boolean;
}): string {
  const { entity } = params;
  const label = normalizeLabel(entity.label);
  const state = factString(entity, 'state', 'unknown');
  const trackerState = factString(entity, 'trackerState', 'unknown');
  const reason = factString(entity, 'reason', 'unknown');
  const waitsOn = factString(entity, 'waitsOn', 'unknown');
  const opened = factString(entity, 'opened', 'unknown');
  const changed = factString(entity, 'changed', 'unknown');
  const inRevision = factString(entity, 'inRevision', 'unknown');
  const cost = factString(entity, 'cost', 'unknown');
  const verified = factString(entity, 'verified', 'unknown');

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
    const listHtml = renderFoldableLinkList(items, 'served goals');
    const r = params.polarisUnavailableReason ?? 'Polaris evidence is incomplete.';
    servesHtml = params.polarisObserved
      ? listHtml
      : `${listHtml}\n          <p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(r)} Goal links may be incomplete.</p>`;
  } else if (!params.polarisObserved) {
    const r = params.polarisUnavailableReason ?? 'Polaris had no read or partial sources.';
    servesHtml = `<p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(r)}</p>`;
  } else {
    servesHtml = '<p class="muted">No goal recorded.</p>';
  }

  let touchesHtml: string;
  if (params.touchesLinks.length > 0) {
    const items = params.touchesLinks.map((l) =>
      renderWorkLinkItem(l, params.goalTitles, params.partTitles, params.workTitles),
    );
    const listHtml = renderFoldableLinkList(items, 'touched parts');
    const r = params.orreryUnavailableReason ?? 'Orrery evidence is incomplete.';
    touchesHtml = params.orreryObserved
      ? listHtml
      : `${listHtml}\n          <p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(r)} Part links may be incomplete.</p>`;
  } else if (!params.orreryObserved) {
    const r = params.orreryUnavailableReason ?? 'Orrery had no read or partial sources.';
    touchesHtml = `<p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(r)}</p>`;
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
    const items = params.requiredByLinks.map((l) => renderRequiredByItem(l, params.workTitles));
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
        <dl class="facts-dl">
          <div><dt>Waits on</dt><dd>${renderFactOrUnknown(waitsOn)}</dd></div>
          <div><dt>Opened</dt><dd>${renderFactOrUnknown(opened)}</dd></div>
          <div><dt>Changed</dt><dd>${renderFactOrUnknown(changed)}</dd></div>
          <div><dt>In pinned revision</dt><dd>${renderFactOrUnknown(inRevision)}</dd></div>
          <div><dt>Cost</dt><dd>${renderFactOrUnknown(cost)}</dd></div>
          <div><dt>Goal verification</dt><dd>${renderFactOrUnknown(verified)}</dd></div>
        </dl>
        <p class="muted"><strong>Sources:</strong> ${sourceList}</p>
        <div class="links-group">
          <h4>Serves</h4>
          ${servesHtml}
        </div>
        <div class="links-group">
          <h4>Touches</h4>
          ${touchesHtml}
        </div>
        <div class="links-group">
          <h4>Requires</h4>
          ${requiresHtml}
        </div>
        <div class="links-group">
          <h4>Required by</h4>
          ${requiredByHtml}
        </div>
      </article>`;
}

function renderClosedRow(params: {
  readonly entity: SurfaceEntity;
  readonly sourceLocators: ReadonlyMap<string, string>;
  readonly links: readonly SurfaceLink[];
  readonly requiredByLinks: readonly SurfaceLink[];
  readonly goalTitles: ReadonlyMap<string, string>;
  readonly partTitles: ReadonlyMap<string, string>;
  readonly workTitles: ReadonlyMap<string, string>;
}): string {
  const { entity } = params;
  const label = normalizeLabel(entity.label);
  const trackerState = formatClosedTrackerState(factString(entity, 'trackerState', 'unknown'));
  const closedDate = factString(entity, 'closed', 'unknown');
  const inRevision = factString(entity, 'inRevision', 'unknown');
  const verified = factString(entity, 'verified', 'unknown');
  const sources = (entity.sources ?? [])
    .map((ref) => `<code>${escapeHtml(formatSourceRefDisplay(ref, params.sourceLocators))}</code>`)
    .join(', ');

  const linkBlocks: string[] = [];
  if (params.links.length > 0) {
    const items = params.links.map((l) =>
      renderWorkLinkItem(l, params.goalTitles, params.partTitles, params.workTitles),
    );
    linkBlocks.push(renderFoldableLinkList(items, 'observed links'));
  }
  if (params.requiredByLinks.length > 0) {
    const items = params.requiredByLinks.map((l) => renderRequiredByItem(l, params.workTitles));
    linkBlocks.push(`<div><strong>Required by:</strong>${renderFoldableLinkList(items, 'dependent items')}</div>`);
  }
  const linksHtml = linkBlocks.length > 0 ? linkBlocks.join('\n') : '<span class="muted">none</span>';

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

/** Render `<out>/trajectory/index.html` from `data/trajectory.json` and optional sibling data files. */
export function renderTrajectoryPage(outDir: string): TrajectoryPageResult | TrajectoryPageError {
  const loadedCapture = loadValidatedSiteCapture(outDir, undefined, { requireWritable: true });
  if (!loadedCapture.ok) return { ok: false, exitCode: loadedCapture.exitCode, error: loadedCapture.error };
  const { outReal } = loadedCapture;
  const rawCapture = loadedCapture.capture;
  const capture = screenCaptureMetadata(rawCapture).capture;

  const loadedTraj = readTypedSurfaceRecord(outReal, 'trajectory', rawCapture);
  if (loadedTraj.status !== 'ok') {
    return { ok: false, exitCode: 2, error: loadedTraj.reason };
  }
  const trajectory = screenSurfaceRecord(loadedTraj.record).record;

  const goalsState = readSiblingSurface(outReal, 'polaris', rawCapture);
  const partsState = readSiblingSurface(outReal, 'orrery', rawCapture);
  const goalsSurface = goalsState.record;
  const partsSurface = partsState.record;
  const goalsObserved = goalsState.complete;
  const partsObserved = partsState.complete;
  const openWorkAvailability = assessTrajectoryOpenWorkEvidence(trajectory);
  const openWorkObserved = openWorkAvailability.kind === 'complete';
  const openWorkUnavailableReason =
    openWorkAvailability.kind === 'complete' ? null : openWorkAvailability.reason;
  const trajectoryObserved = hasReadSource(trajectory);

  const goalsUnavailableReason = formatSiblingUnavailableReason('Polaris', goalsState);
  const partsUnavailableReason = formatSiblingUnavailableReason('Orrery', partsState);

  const sourceLocators = new Map(trajectory.sources.map((s) => [s.id, s.locator]));
  const goalTitles = new Map((goalsSurface?.entities ?? []).map((g) => [g.id, g.title]));
  const partTitles = new Map((partsSurface?.entities ?? []).map((p) => [p.id, p.title]));
  const workTitles = new Map(trajectory.entities.map((w) => [w.id, w.title]));

  const openEntities: SurfaceEntity[] = [];
  const deferredEntities: SurfaceEntity[] = [];
  const closedEntities: SurfaceEntity[] = [];
  for (const entity of trajectory.entities) {
    const state = factString(entity, 'state', 'unknown');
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
    goalsUnavailableReason,
    openWorkObserved,
    openWorkUnavailableReason,
    openEntityMap,
    trajectoryLinks: trajectory.links,
  });

  // 3. Dependency path
  const dependencyPathHtml = renderDependencyPathSection({
    openWorkObserved,
    openWorkUnavailableReason,
    openEntities,
    openEntityMap,
    openRequiresLinks,
    metrics,
  });

  // 4. Open work
  const openWorkReasonText = openWorkUnavailableReason ?? 'No open-work tracker was read.';
  const openHeadingCount = openWorkObserved ? String(openEntities.length) : '<span class="label unknown">unknown</span>';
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
              polarisObserved: goalsObserved,
              polarisUnavailableReason: goalsUnavailableReason,
              orreryObserved: partsObserved,
              orreryUnavailableReason: partsUnavailableReason,
              isBottleneck: entity.id === metrics.topBottleneckId,
            }),
          )
          .join('\n      ')
      : openWorkObserved
        ? '<p class="muted">No open work items recorded.</p>'
        : `<p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(openWorkReasonText)} Open work is unknown.</p>`;

  // 5. Deferred work
  const deferredHeadingCount = openWorkObserved
    ? String(deferredEntities.length)
    : '<span class="label unknown">unknown</span>';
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
              polarisObserved: goalsObserved,
              polarisUnavailableReason: goalsUnavailableReason,
              orreryObserved: partsObserved,
              orreryUnavailableReason: partsUnavailableReason,
              isBottleneck: false,
            }),
          )
          .join('\n      ')
      : openWorkObserved
        ? '<p class="muted">No deferred work items recorded.</p>'
        : `<p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(openWorkReasonText)} Deferred work is unknown.</p>`;

  // 6. Closed work (exact 1 <tr> per closed item, outside closed <details>)
  const closedHeadingCount = trajectoryObserved
    ? String(closedEntities.length)
    : '<span class="label unknown">unknown</span>';
  const closedTableHtml = `<table data-trajectory-table="closed-work">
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
                  requiredByLinks: requiredByWork.get(entity.id) ?? [],
                  goalTitles,
                  partTitles,
                  workTitles,
                }),
              )
              .join('\n            ')}
          </tbody>
        </table>`;
  const closedWorkHtml =
    closedEntities.length > 0
      ? renderTableWrap(closedTableHtml, 'Recently closed work items')
      : trajectoryObserved
        ? '<p class="muted">No recently closed work items recorded in this window.</p>'
        : '<p class="muted"><span class="label unknown">unknown</span> — No tracker or Git log source was read.</p>';

  // 7. Recent changes
  const closedInRevYes = closedEntities.filter((e) => factString(e, 'inRevision', 'unknown') === 'yes').length;
  const closedInRevNo = closedEntities.filter((e) => factString(e, 'inRevision', 'unknown') === 'no').length;
  const closedInRevUnknown = closedEntities.length - closedInRevYes - closedInRevNo;
  const anyGoalEvidence = closedEntities.some((e) => factString(e, 'verified', 'unknown') !== 'unknown');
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
  if (!openWorkObserved) {
    unlinkedOpenHtml = `<p><span class="label unknown">unknown</span> — ${escapeHtml(openWorkReasonText)} Unlinked open work is unknown.</p>`;
  } else if (!goalsObserved || goalsSurface === null) {
    const r = goalsUnavailableReason ?? 'Polaris had no read or partial sources.';
    unlinkedOpenHtml = `<p><span class="label unknown">unknown</span> — ${escapeHtml(r)} Unlinked open work cannot be determined.</p>`;
  } else if (openEntities.length === 0) {
    unlinkedOpenHtml = '<p class="muted">No open work items recorded.</p>';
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
        const state = factString(work, 'state', 'unknown');
        return `<li><a href="#${escapeHtml(work.id)}">${escapeHtml(truncateSvgText(work.title, MAX_LINK_TITLE_LEN))}</a> <span class="entity-id">${escapeHtml(work.id)}</span> <span class="state-badge state-${escapeHtml(state)}">${escapeHtml(state)}</span></li>`;
      });
      unlinkedOpenHtml = renderFoldableLinkList(items, 'open work items serving no recorded goal');
    }
  }

  const companions = detectSiteCompanions(outReal);
  const companionBannerHtml =
    companions.trajectoryAtlas !== null ? renderInteractiveCompanionBanner(companions.trajectoryAtlas) : '';

  const bodyHtml = `    <section class="headline-panel" data-trajectory-section="headline" aria-labelledby="trajectory-heading">
      <h1 id="trajectory-heading">${escapeHtml(capture.project.name)} — Trajectory</h1>
      <p class="headline-question">Where is this project heading, what is in the way, and what depends on the next choice?</p>
      <p class="headline-answer" data-headline>${escapeHtml(trajectory.headline.text)} <span class="label ${headlineLabel}">${headlineLabel}</span></p>
      ${headlineReasonHtml}
    </section>

    ${companionBannerHtml}

    <section data-trajectory-section="destinations" aria-labelledby="destinations-heading">
      <h2 id="destinations-heading">Goals as destinations</h2>
      ${destinationsHtml}
    </section>

    <section data-trajectory-section="dependency-path" aria-labelledby="dep-path-heading">
      <h2 id="dep-path-heading">Dependency path</h2>
      ${dependencyPathHtml}
    </section>

    <section data-trajectory-section="open-work" aria-labelledby="open-work-heading">
      <h2 id="open-work-heading">Open work (${openHeadingCount})</h2>
      ${openWorkHtml}
    </section>

    <section class="apart-section" data-trajectory-section="deferred-work" aria-labelledby="deferred-work-heading">
      <h2 id="deferred-work-heading">Deferred work (${deferredHeadingCount})</h2>
      <p class="muted">Deferred items are listed apart from open work and excluded from open-work gap totals.</p>
      ${deferredWorkHtml}
    </section>

    <section data-trajectory-section="closed-work" aria-labelledby="closed-work-heading">
      <h2 id="closed-work-heading">Closed work (${closedHeadingCount})</h2>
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
      ${renderDisagreementsSection(trajectory, 'No source disagreements recorded.')}
    </section>

    <section data-trajectory-section="unknowns" aria-labelledby="unknowns-heading">
      <h2 id="unknowns-heading">What this page does not know</h2>
      ${renderUnknownsSection(trajectory)}
    </section>

    <section data-trajectory-section="sources" aria-labelledby="sources-heading">
      <h2 id="sources-heading">Source coverage</h2>
      ${renderSourcesSection(trajectory, 'data-trajectory-table="sources"')}
    </section>`;

  const html = renderPageShell({
    capture,
    page: 'trajectory',
    title: `${capture.project.name} — Trajectory`,
    assetPrefix: '..',
    bodyHtml,
    extraHeadHtml: TRAJECTORY_PAGE_STYLE,
    companions,
  });

  const pagePath = path.join(outReal, 'trajectory', 'index.html');
  writeSiteFileAtomic(outReal, 'trajectory/index.html', html);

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
