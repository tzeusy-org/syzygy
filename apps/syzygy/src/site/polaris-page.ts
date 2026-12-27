// `syzygy site polaris page`: renders `<out>/polaris/index.html` from `data/polaris.json`
// (plus optional `orrery.json` and `trajectory.json` incoming links) and verifies the
// five Polaris reader questions against the rendered HTML.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resolvePathIntent } from '../path-intent.js';
import { detectSiteCompanions, renderInteractiveCompanionBanner } from './companions.js';
import {
  hasReadSource,
  isActiveGoal,
  isWithinPath,
  loadValidatedSiteCapture,
  writeSiteFileAtomic,
  type SurfaceEntity,
  type SurfaceLink,
  type SurfaceRecord,
} from './contract.js';
import {
  HTML_VOID_TAGS,
  extractUnconditionalCssHidingRules,
  findMatchingHidingRule,
  findTagEnd,
  hasElementDirectHiding,
  parseTagAttributes,
  type HtmlElementSnapshot,
} from './css-html-scan.js';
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

interface PolarisReaderQuestionCheck {
  readonly id: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'Q5';
  readonly question: string;
  readonly passed: boolean;
  readonly detail: string;
  readonly failures: readonly string[];
}

interface PolarisReaderVerification {
  readonly passed: boolean;
  readonly checks: readonly PolarisReaderQuestionCheck[];
}

export interface PolarisPageResult {
  readonly ok: true;
  readonly outDir: string;
  readonly pagePath: string;
  readonly entitiesRendered: number;
  readonly incomingRealizes: number;
  readonly incomingServes: number;
  readonly supplementLinked: boolean;
  readonly readerQuestions: PolarisReaderVerification;
}

interface PolarisPageError {
  readonly ok: false;
  readonly exitCode?: 1 | 2;
  readonly error: string;
}

const MAX_SVG_NODES = 60;

const POLARIS_PAGE_STYLE = `<style>
.polaris-purpose-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
  gap: 0.85rem;
  margin-top: 0.75rem;
}
.polaris-purpose-box {
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
  border-radius: 5px;
  padding: 0.75rem 0.9rem;
}
.polaris-purpose-box h2 {
  font-size: 0.92rem;
  margin: 0 0 0.35rem;
  border-bottom: none;
  padding-bottom: 0;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--text-secondary);
}
.work-state {
  display: inline-block;
  font-size: 0.76rem;
  font-weight: 600;
  padding: 0.08rem 0.4rem;
  border-radius: 3px;
  background: var(--bg-subtle);
  color: var(--text-primary);
  border: 1px solid var(--border-color);
}
.polaris-limits-section {
  background: #fffafa;
  border: 1px solid #d6b4b4;
  border-left: 4px solid #991b1b;
  border-radius: 6px;
  padding: 1rem;
  margin: 1.5rem 0;
}
.polaris-limits-section > h2 {
  margin-top: 0;
  border-bottom-color: #e2c5c5;
}
.polaris-supplement {
  background: var(--inferred-bg);
  border: 1px solid var(--inferred-border);
  border-left: 4px solid var(--inferred-border);
  border-radius: 6px;
  padding: 0.85rem 1rem;
  margin: 1.25rem 0;
}
</style>`;

function hasExplanationSupplement(outReal: string): boolean {
  const candidate = path.join(outReal, 'polaris', 'explanation', 'index.html');
  const intent = resolvePathIntent(candidate);
  if (!intent.resolved || !isWithinPath(outReal, intent.realPath)) return false;
  try {
    return fs.statSync(intent.realPath).isFile();
  } catch {
    return false;
  }
}

function goalKindOf(entity: SurfaceEntity): string {
  return factString(entity, 'kind') ?? 'unknown';
}

function goalStandingOf(entity: SurfaceEntity): string {
  return factString(entity, 'standing') ?? 'unstated';
}

function workStateSortRank(state: string): number {
  const lower = state.toLowerCase();
  if (lower === 'closed') return 30;
  if (lower === 'deferred') return 20;
  if (lower === 'active' || lower === 'in-progress' || lower === 'in_progress') return 1;
  if (lower === 'blocked') return 2;
  if (lower === 'ready' || lower === 'open') return 3;
  return 5;
}

interface GoalBuckets {
  readonly purposes: readonly SurfaceEntity[];
  readonly activeGoals: readonly SurfaceEntity[];
  readonly limits: readonly SurfaceEntity[];
  readonly retiredGoals: readonly SurfaceEntity[];
  readonly otherGoals: readonly SurfaceEntity[];
}

function partitionGoals(entities: readonly SurfaceEntity[]): GoalBuckets {
  const purposes: SurfaceEntity[] = [];
  const activeGoals: SurfaceEntity[] = [];
  const limits: SurfaceEntity[] = [];
  const retiredGoals: SurfaceEntity[] = [];
  const otherGoals: SurfaceEntity[] = [];

  for (const entity of entities) {
    const kind = goalKindOf(entity);
    const standing = goalStandingOf(entity);
    if (kind === 'purpose') {
      purposes.push(entity);
    } else if (kind === 'limit') {
      limits.push(entity);
    } else if (standing === 'retired') {
      retiredGoals.push(entity);
    } else if (isActiveGoal(entity)) {
      activeGoals.push(entity);
    } else {
      otherGoals.push(entity);
    }
  }
  return { purposes, activeGoals, limits, retiredGoals, otherGoals };
}

interface SvgNodeRect {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly cx: number;
  readonly row: number;
  readonly band: 'purpose' | 'active' | 'separated';
}

function selectSvgDisplayEntities(buckets: GoalBuckets): {
  readonly primaryPurpose: SurfaceEntity | undefined;
  readonly activeGoals: readonly SurfaceEntity[];
  readonly separatedGoals: readonly SurfaceEntity[];
  readonly displayedIds: readonly string[];
  readonly omittedCount: number;
} {
  const primaryPurpose = buckets.purposes[0];
  const allSeparated = [
    ...buckets.purposes.slice(1),
    ...buckets.limits,
    ...buckets.retiredGoals,
    ...buckets.otherGoals,
  ];
  const totalEntities = (primaryPurpose !== undefined ? 1 : 0) + buckets.activeGoals.length + allSeparated.length;
  if (totalEntities <= MAX_SVG_NODES) {
    const displayedIds: string[] = [];
    if (primaryPurpose !== undefined) displayedIds.push(primaryPurpose.id);
    for (const g of buckets.activeGoals) displayedIds.push(g.id);
    for (const g of allSeparated) displayedIds.push(g.id);
    return {
      primaryPurpose,
      activeGoals: buckets.activeGoals,
      separatedGoals: allSeparated,
      displayedIds,
      omittedCount: 0,
    };
  }
  let budget = MAX_SVG_NODES - (primaryPurpose !== undefined ? 1 : 0);
  const activeSlice = buckets.activeGoals.slice(0, budget);
  budget -= activeSlice.length;
  const separatedSlice = allSeparated.slice(0, Math.max(0, budget));
  const displayedIds: string[] = [];
  if (primaryPurpose !== undefined) displayedIds.push(primaryPurpose.id);
  for (const g of activeSlice) displayedIds.push(g.id);
  for (const g of separatedSlice) displayedIds.push(g.id);
  return {
    primaryPurpose,
    activeGoals: activeSlice,
    separatedGoals: separatedSlice,
    displayedIds,
    omittedCount: totalEntities - displayedIds.length,
  };
}

function renderHierarchySvg(
  projectName: string,
  buckets: GoalBuckets,
  partOfLinks: readonly SurfaceLink[],
  polarisObserved: boolean,
): { readonly svgHtml: string; readonly omittedCount: number } {
  const svgWidth = 860;
  const padX = 28;
  const gutterX = 12;
  const boxW = 252;
  const boxH = 58;
  const gapX = 24;
  const gapY = 20;
  const cols = 3;

  const selected = selectSvgDisplayEntities(buckets);
  const primaryPurpose = selected.primaryPurpose;
  const nodeRects = new Map<string, SvgNodeRect>();
  const elements: string[] = [];
  let cursorY = 18;

  // Band 1: Purpose
  const purposeBoxW = 540;
  const purposeBoxH = 58;
  const purposeX = Math.round((svgWidth - purposeBoxW) / 2);
  const purposeCenterX = purposeX + Math.round(purposeBoxW / 2);
  const purposeBottomY = cursorY + purposeBoxH;

  if (primaryPurpose !== undefined) {
    const pTitle = truncateSvgText(primaryPurpose.title, 54);
    const pSub = truncateSvgText(`${goalStandingOf(primaryPurpose)} · ${primaryPurpose.id}`, 64);
    nodeRects.set(primaryPurpose.id, {
      id: primaryPurpose.id,
      x: purposeX,
      y: cursorY,
      w: purposeBoxW,
      h: purposeBoxH,
      cx: purposeCenterX,
      row: -1,
      band: 'purpose',
    });
    elements.push(
      `<g data-band="purpose" data-node="${escapeHtml(primaryPurpose.id)}">` +
        `<rect x="${purposeX}" y="${cursorY}" width="${purposeBoxW}" height="${purposeBoxH}" rx="8" fill="#e8f1fb" stroke="#0b4f8c" stroke-width="2"/>` +
        `<text x="${purposeCenterX}" y="${cursorY + 24}" text-anchor="middle" font-size="13" font-weight="700" fill="#14191f">${escapeHtml(pTitle)}</text>` +
        `<text x="${purposeCenterX}" y="${cursorY + 43}" text-anchor="middle" font-size="11" fill="#475569">PURPOSE · ${escapeHtml(pSub)}</text>` +
        `</g>`,
    );
  } else {
    elements.push(
      `<g data-band="purpose">` +
        `<rect x="${purposeX}" y="${cursorY}" width="${purposeBoxW}" height="${purposeBoxH}" rx="8" fill="#fef3c7" stroke="#92400e" stroke-width="2" stroke-dasharray="6 4"/>` +
        `<text x="${purposeCenterX}" y="${cursorY + 24}" text-anchor="middle" font-size="13" font-weight="700" fill="#78350f">Purpose: unknown</text>` +
        `<text x="${purposeCenterX}" y="${cursorY + 43}" text-anchor="middle" font-size="11" fill="#78350f">No inspected source declared an overall project purpose</text>` +
        `</g>`,
    );
  }

  cursorY = purposeBottomY + 30;
  const activeCountLabel = polarisObserved ? String(buckets.activeGoals.length) : 'unknown';

  // Band 2: Active promises (outcome & capability, non-retired)
  elements.push(
    `<text x="${padX}" y="${cursorY}" font-size="12" font-weight="700" fill="#14191f">Active promises (${activeCountLabel})</text>`,
  );
  cursorY += 14;

  const activeNodes: string[] = [];
  if (selected.activeGoals.length === 0) {
    const emptyMsg = polarisObserved
      ? 'No active outcome or capability goals recorded'
      : 'Active goals unknown (no Polaris sources were read)';
    elements.push(
      `<g data-band="active-goals">` +
        `<rect x="${padX}" y="${cursorY}" width="${svgWidth - padX * 2}" height="44" rx="6" fill="#f8fafc" stroke="#94a3b8" stroke-dasharray="4 3"/>` +
        `<text x="${Math.round(svgWidth / 2)}" y="${cursorY + 27}" text-anchor="middle" font-size="12" fill="#475569">${emptyMsg}</text>` +
        `</g>`,
    );
    cursorY += 62;
  } else {
    const rows = Math.ceil(selected.activeGoals.length / cols);
    for (let i = 0; i < selected.activeGoals.length; i += 1) {
      const goal = selected.activeGoals[i]!;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = padX + col * (boxW + gapX);
      const y = cursorY + row * (boxH + gapY);
      const cx = x + Math.round(boxW / 2);

      nodeRects.set(goal.id, {
        id: goal.id,
        x,
        y,
        w: boxW,
        h: boxH,
        cx,
        row,
        band: 'active',
      });

      const titleText = truncateSvgText(goal.title, 30);
      const metaText = truncateSvgText(`${goalKindOf(goal)} · ${goalStandingOf(goal)}`, 34);
      // Reserve green strictly for epistemic `observed` badges; use neutral slate for capability boxes.
      const fill = goalKindOf(goal) === 'capability' ? '#f8fafc' : '#ffffff';
      const stroke = goalKindOf(goal) === 'capability' ? '#475569' : '#0b4f8c';
      activeNodes.push(
        `<g data-node="${escapeHtml(goal.id)}">` +
          `<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>` +
          `<text x="${x + 12}" y="${y + 24}" font-size="12" font-weight="700" fill="#14191f">${escapeHtml(titleText)}</text>` +
          `<text x="${x + 12}" y="${y + 43}" font-size="11" fill="#475569">${escapeHtml(metaText)}</text>` +
          `</g>`,
      );
    }

    // Draw connectors ONLY for actual `part-of` links present in `polaris.links`, across every row cleanly.
    const spineY = purposeBottomY + 13;
    const edges: string[] = [];
    for (const link of partOfLinks) {
      const child = nodeRects.get(link.from);
      const parent = nodeRects.get(link.to);
      if (child === undefined || parent === undefined) continue;
      const strokeDash = link.label === 'inferred' ? ' stroke-dasharray="4 3"' : '';
      if (parent.band === 'purpose' && child.band === 'active') {
        if (child.row === 0) {
          edges.push(
            `<path data-edge="${escapeHtml(link.from)}->${escapeHtml(link.to)}" d="M ${parent.cx} ${purposeBottomY} L ${parent.cx} ${spineY} L ${child.cx} ${spineY} L ${child.cx} ${child.y}" fill="none" stroke="#64748b" stroke-width="1.5"${strokeDash}/>`,
          );
        } else {
          const rowLaneY = child.y - Math.round(gapY / 2);
          edges.push(
            `<path data-edge="${escapeHtml(link.from)}->${escapeHtml(link.to)}" d="M ${parent.cx} ${purposeBottomY} L ${parent.cx} ${spineY} L ${gutterX} ${spineY} L ${gutterX} ${rowLaneY} L ${child.cx} ${rowLaneY} L ${child.cx} ${child.y}" fill="none" stroke="#64748b" stroke-width="1.5"${strokeDash}/>`,
          );
        }
      } else if (parent.band === 'active' && child.band === 'active') {
        if (child.row > parent.row) {
          const midY = child.y - Math.round(gapY / 2);
          edges.push(
            `<path data-edge="${escapeHtml(link.from)}->${escapeHtml(link.to)}" d="M ${parent.cx} ${parent.y + parent.h} L ${parent.cx} ${midY} L ${child.cx} ${midY} L ${child.cx} ${child.y}" fill="none" stroke="#64748b" stroke-width="1.5"${strokeDash}/>`,
          );
        } else {
          const topLaneY = Math.min(parent.y, child.y) - 8;
          edges.push(
            `<path data-edge="${escapeHtml(link.from)}->${escapeHtml(link.to)}" d="M ${parent.cx} ${parent.y} L ${parent.cx} ${topLaneY} L ${child.cx} ${topLaneY} L ${child.cx} ${child.y}" fill="none" stroke="#64748b" stroke-width="1.5"${strokeDash}/>`,
          );
        }
      }
    }

    elements.push(`<g data-band="active-goals">${edges.join('')}${activeNodes.join('')}</g>`);
    cursorY += rows * (boxH + gapY) + 12;
  }

  // Visual separator between active promises and limits/retired goals
  elements.push(
    `<line x1="${padX}" y1="${cursorY}" x2="${svgWidth - padX}" y2="${cursorY}" stroke="#991b1b" stroke-width="1.5" stroke-dasharray="8 5"/>`,
  );
  cursorY += 16;

  // Band 3: Separated Limits, Retired, and Unclassified Goals band
  const separated = selected.separatedGoals;
  const bandTop = cursorY;
  const bandInnerY = bandTop + 34;
  const sepRows = separated.length === 0 ? 1 : Math.ceil(separated.length / cols);
  const bandHeight = separated.length === 0 ? 78 : 42 + sepRows * (boxH + gapY);

  const sepNodes: string[] = [];
  if (separated.length === 0) {
    sepNodes.push(
      `<text x="${Math.round(svgWidth / 2)}" y="${bandInnerY + 20}" text-anchor="middle" font-size="12" fill="#78350f">No limits or retired goals declared (unknown — see Unknowns below)</text>`,
    );
  } else {
    for (let i = 0; i < separated.length; i += 1) {
      const goal = separated[i]!;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = padX + 12 + col * (boxW - 8 + gapX);
      const y = bandInnerY + row * (boxH + gapY);
      const kind = goalKindOf(goal);
      const isLimit = kind === 'limit';
      const isRetired = !isLimit && goalStandingOf(goal) === 'retired';
      const fill = isLimit ? '#fef2f2' : '#f1f5f9';
      const stroke = isLimit ? '#b91c1c' : '#64748b';
      const dash = isLimit ? '' : ' stroke-dasharray="5 3"';
      const titleText = truncateSvgText(goal.title, 28);
      const tagLabel = isLimit ? 'LIMIT' : isRetired ? 'RETIRED' : kind === 'purpose' ? 'PURPOSE' : 'UNCLASSIFIED';
      const metaText = truncateSvgText(`${tagLabel} · ${goalStandingOf(goal)}`, 32);
      sepNodes.push(
        `<g data-node="${escapeHtml(goal.id)}">` +
          `<rect x="${x}" y="${y}" width="${boxW - 8}" height="${boxH}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="1.5"${dash}/>` +
          `<text x="${x + 12}" y="${y + 24}" font-size="12" font-weight="700" fill="${isLimit ? '#7f1d1d' : '#334155'}">${escapeHtml(titleText)}</text>` +
          `<text x="${x + 12}" y="${y + 43}" font-size="11" fill="#475569">${escapeHtml(metaText)}</text>` +
          `</g>`,
      );
    }
  }

  const sepCountsLabel = polarisObserved
    ? `${buckets.limits.length} limit, ${buckets.retiredGoals.length} retired`
    : 'unknown';
  elements.push(
    `<g data-band="limits-retired">` +
      `<rect x="${padX}" y="${bandTop}" width="${svgWidth - padX * 2}" height="${bandHeight}" rx="8" fill="#fff8f8" stroke="#d6b4b4" stroke-width="1.5"/>` +
      `<text x="${padX + 12}" y="${bandTop + 21}" font-size="12" font-weight="700" fill="#7f1d1d">Limits and retired goals — apart from active promises (${sepCountsLabel})</text>` +
      `${sepNodes.join('')}` +
      `</g>`,
  );

  const totalHeight = bandTop + bandHeight + 18;
  const titleText = `${projectName} Polaris goal hierarchy`;
  const omittedNote =
    selected.omittedCount > 0
      ? ` Showing ${selected.displayedIds.length} of ${selected.displayedIds.length + selected.omittedCount} goals (${selected.omittedCount} omitted from diagram; see full table below).`
      : '';
  const descText =
    `Purpose (${buckets.purposes.length}), active promises (${buckets.activeGoals.length}), and visually separated limits (${buckets.limits.length}) and retired goals (${buckets.retiredGoals.length}).${omittedNote}`;

  const svgHtml = `<svg class="figure-svg" viewBox="0 0 ${svgWidth} ${totalHeight}" role="img" aria-labelledby="polaris-figure-title polaris-figure-desc" xmlns="http://www.w3.org/2000/svg">
        <title id="polaris-figure-title">${escapeHtml(titleText)}</title>
        <desc id="polaris-figure-desc">${escapeHtml(descText)}</desc>
        ${elements.join('\n        ')}
      </svg>`;

  return { svgHtml, omittedCount: selected.omittedCount };
}

function renderHierarchyTable(params: {
  readonly polaris: SurfaceRecord;
  readonly parentByGoal: ReadonlyMap<string, string>;
  readonly realizesByGoal: ReadonlyMap<string, readonly SurfaceLink[]>;
  readonly servesByGoal: ReadonlyMap<string, readonly SurfaceLink[]>;
  readonly orreryObserved: boolean;
  readonly trajectoryOpenWorkObserved: boolean;
}): string {
  if (params.polaris.entities.length === 0) {
    return hasReadSource(params.polaris)
      ? '<p class="muted">No goals were recorded in <code>data/polaris.json</code>.</p>'
      : '<p class="muted"><span class="label unknown">unknown</span> — No Polaris sources were read.</p>';
  }
  const rows = params.polaris.entities.map((entity) => {
    const kind = goalKindOf(entity);
    const standing = goalStandingOf(entity);
    const group =
      kind === 'purpose'
        ? 'Purpose'
        : kind === 'limit'
          ? 'Limit (apart)'
          : standing === 'retired'
            ? 'Retired (apart)'
            : isActiveGoal(entity)
              ? 'Active promise'
              : 'Unclassified (apart)';
    const parentId = params.parentByGoal.get(entity.id);
    const parentCell = parentId !== undefined
      ? `<a href="#${escapeHtml(parentId)}">${escapeHtml(parentId)}</a>`
      : '—';
    const realizesCount = params.orreryObserved
      ? String((params.realizesByGoal.get(entity.id) ?? []).length)
      : '<span class="label unknown">unknown</span>';
    const servesCount = params.trajectoryOpenWorkObserved
      ? String((params.servesByGoal.get(entity.id) ?? []).length)
      : '<span class="label unknown">unknown</span>';
    const label = normalizeLabel(entity.label);

    return `<tr data-row-entity="${escapeHtml(entity.id)}">
              <td><a href="#${escapeHtml(entity.id)}">${escapeHtml(entity.title)}</a> <span class="entity-id">${escapeHtml(entity.id)}</span></td>
              <td>${escapeHtml(group)}</td>
              <td>${escapeHtml(kind)}</td>
              <td>${escapeHtml(standing)}</td>
              <td><span class="label ${label}">${label}</span></td>
              <td>${parentCell}</td>
              <td>${realizesCount}</td>
              <td>${servesCount}</td>
            </tr>`;
  });

  const tableHtml = `<table data-polaris-table="goal-hierarchy">
          <thead>
            <tr>
              <th scope="col">Goal</th>
              <th scope="col">Group</th>
              <th scope="col">Kind</th>
              <th scope="col">Standing</th>
              <th scope="col">Label</th>
              <th scope="col">Parent (part-of)</th>
              <th scope="col">Realized by</th>
              <th scope="col">Served by</th>
            </tr>
          </thead>
          <tbody>
            ${rows.join('\n            ')}
          </tbody>
        </table>`;
  return renderTableWrap(tableHtml, 'Goal hierarchy');
}

function renderGoalArticle(params: {
  readonly entity: SurfaceEntity;
  readonly sourceLocators: ReadonlyMap<string, string>;
  readonly parentLinks: readonly SurfaceLink[];
  readonly childLinks: readonly SurfaceLink[];
  readonly goalTitles: ReadonlyMap<string, string>;
  readonly realizesLinks: readonly SurfaceLink[];
  readonly servesLinks: readonly SurfaceLink[];
  readonly partTitles: ReadonlyMap<string, string>;
  readonly workMeta: ReadonlyMap<string, { readonly title: string; readonly state: string }>;
  readonly orreryObserved: boolean;
  readonly orreryUnavailableReason: string | null;
  readonly trajectoryObserved: boolean;
  readonly trajectoryOpenWorkObserved: boolean;
  readonly trajectoryUnavailableReason: string | null;
}): string {
  const { entity } = params;
  const label = normalizeLabel(entity.label);
  const kind = goalKindOf(entity);
  const standing = goalStandingOf(entity);
  const statement = factString(entity, 'statement') ?? entity.title;
  const quote = factString(entity, 'quote');
  const problem = kind === 'purpose' ? factString(entity, 'problem') ?? 'unknown' : undefined;
  const active = isActiveGoal(entity);

  const kindBadgeClass = kind === 'limit' ? 'badge badge-limit' : 'badge';
  const standingBadgeClass = standing === 'retired' ? 'badge badge-retired' : 'badge';

  const sourceList = (entity.sources ?? []).length > 0
    ? (entity.sources ?? [])
        .map((ref) => `<code>${escapeHtml(formatSourceRefDisplay(ref, params.sourceLocators))}</code>`)
        .join(', ')
    : '<span class="label unknown">unknown</span> (no source ref recorded)';

  const problemBlock =
    problem !== undefined
      ? problem === 'unknown'
        ? '<p><strong>Problem:</strong> <span class="label unknown">unknown</span> — No inspected source states the motivating problem.</p>'
        : `<p><strong>Problem:</strong> ${escapeHtml(problem)}</p>`
      : '';

  const quoteBlock = quote !== undefined ? `<blockquote class="quote-block">“${escapeHtml(quote)}”</blockquote>` : '';

  const parentBlock =
    params.parentLinks.length > 0
      ? `<div class="links-group">
          <h4>Part of</h4>
          ${renderFoldableLinkList(
            params.parentLinks.map((link) =>
              renderLinkListItem({
                from: link.from,
                relation: link.relation,
                to: link.to,
                href: `#${link.to}`,
                title: params.goalTitles.get(link.to) ?? link.to,
                targetId: link.to,
                label: link.label,
                why: link.why,
              }),
            ),
            'parent goals',
          )}
        </div>`
      : '';

  const childrenBlock =
    params.childLinks.length > 0
      ? `<div class="links-group">
          <h4>Sub-goals</h4>
          ${renderFoldableLinkList(
            params.childLinks.map((link) =>
              renderLinkListItem({
                from: link.from,
                relation: link.relation,
                to: link.to,
                href: `#${link.from}`,
                title: params.goalTitles.get(link.from) ?? link.from,
                targetId: link.from,
                label: link.label,
                why: link.why,
              }),
            ),
            'sub-goals',
          )}
        </div>`
      : '';

  // Realized by (orrery -> polaris)
  let realizedHtml: string;
  if (params.realizesLinks.length > 0) {
    const items = params.realizesLinks.map((link) =>
      renderLinkListItem({
        from: link.from,
        relation: link.relation,
        to: link.to,
        href: `../orrery/index.html#${link.from}`,
        title: params.partTitles.get(link.from) ?? link.from,
        targetId: link.from,
        label: link.label,
        why: link.why ?? (link.label === 'unknown' ? link.reason : undefined),
      }),
    );
    const listHtml = renderFoldableLinkList(items, 'realizing parts');
    const orreryNote = params.orreryUnavailableReason ?? 'Orrery evidence is incomplete.';
    realizedHtml = params.orreryObserved
      ? listHtml
      : `${listHtml}\n          <p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(orreryNote)} Realizing parts for this goal may be incomplete.</p>`;
  } else if (!params.orreryObserved) {
    const reason = params.orreryUnavailableReason ?? 'Orrery had no read or partial sources.';
    realizedHtml = `<p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(reason)}</p>`;
  } else if (active) {
    realizedHtml = '<p class="muted">No part recorded.</p>';
  } else {
    realizedHtml = '<p class="muted">Listed apart (non-active goal; not counted as a gap).</p>';
  }

  // Served by (trajectory -> polaris), sorted open before deferred before closed
  let servedHtml: string;
  if (params.servesLinks.length > 0) {
    const sorted = [...params.servesLinks].sort((a, b) => {
      const stateA = params.workMeta.get(a.from)?.state ?? 'unknown';
      const stateB = params.workMeta.get(b.from)?.state ?? 'unknown';
      const rankDiff = workStateSortRank(stateA) - workStateSortRank(stateB);
      if (rankDiff !== 0) return rankDiff;
      return a.from < b.from ? -1 : a.from > b.from ? 1 : 0;
    });
    const items = sorted.map((link) => {
      const meta = params.workMeta.get(link.from);
      return renderLinkListItem({
        from: link.from,
        relation: link.relation,
        to: link.to,
        href: `../trajectory/index.html#${link.from}`,
        title: meta?.title ?? link.from,
        targetId: link.from,
        label: link.label,
        stateText: meta?.state ?? 'unknown',
        why: link.why,
      });
    });
    const listHtml = renderFoldableLinkList(items, 'serving work items');
    const openWorkNote = params.trajectoryUnavailableReason ?? 'No open-work tracker was read.';
    servedHtml = params.trajectoryObserved && params.trajectoryOpenWorkObserved
      ? listHtml
      : `${listHtml}\n          <p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(openWorkNote)} Open work serving this goal may be incomplete.</p>`;
  } else if (!params.trajectoryObserved || !params.trajectoryOpenWorkObserved) {
    const reason = params.trajectoryUnavailableReason ?? 'Trajectory had no read or partial sources.';
    servedHtml = `<p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(reason)}</p>`;
  } else if (active) {
    servedHtml = '<p class="muted">No work recorded.</p>';
  } else {
    servedHtml = '<p class="muted">Listed apart (non-active goal; not counted as a gap).</p>';
  }

  return `<article class="entity" id="${escapeHtml(entity.id)}" data-kind="${escapeHtml(kind)}" data-standing="${escapeHtml(standing)}">
        <div class="entity-header">
          <h3>${escapeHtml(entity.title)}</h3>
          <span class="entity-id">${escapeHtml(entity.id)}</span>
        </div>
        <div class="entity-meta-row">
          <span class="label ${label}">${label}</span>
          <span class="${kindBadgeClass}">kind: ${escapeHtml(kind)}</span>
          <span class="${standingBadgeClass}">standing: ${escapeHtml(standing)}</span>
        </div>
        <p>${escapeHtml(statement)}</p>
        ${problemBlock}
        ${quoteBlock}
        <p class="muted"><strong>Sources:</strong> ${sourceList}</p>
        ${parentBlock}
        ${childrenBlock}
        <div class="links-group">
          <h4>Realized by</h4>
          ${realizedHtml}
        </div>
        <div class="links-group">
          <h4>Served by</h4>
          ${servedHtml}
        </div>
      </article>`;
}

function extractSectionSlice(html: string, sectionName: string): string | null {
  const marker = `data-polaris-section="${sectionName}"`;
  const idx = html.indexOf(marker);
  if (idx < 0) return null;
  const openStart = html.lastIndexOf('<section', idx);
  if (openStart < 0) return null;
  let depth = 0;
  const tagRe = /<(\/?)section\b[^>]*>/giu;
  tagRe.lastIndex = openStart;
  for (;;) {
    const m = tagRe.exec(html);
    if (m === null) break;
    if (m[1] === '/') {
      depth -= 1;
      if (depth <= 0) {
        return html.slice(openStart, m.index + m[0].length);
      }
    } else {
      depth += 1;
    }
  }
  return html.slice(openStart);
}

function extractBalancedElementFrom(html: string, openStart: number, tagName: string): string | null {
  let depth = 0;
  const tagRe = new RegExp(`<(\\/?)${tagName}\\b[^>]*>`, 'giu');
  tagRe.lastIndex = openStart;
  for (;;) {
    const m = tagRe.exec(html);
    if (m === null) break;
    if (m[1] === '/') {
      depth -= 1;
      if (depth <= 0) {
        return html.slice(openStart, m.index + m[0].length);
      }
    } else {
      depth += 1;
    }
  }
  return null;
}

function extractHeadlineElement(html: string): string | null {
  const match = /<([a-z][a-z0-9]*)\b[^>]*\bdata-headline(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?[^>]*>/iu.exec(html);
  if (match === null) return null;
  const tagName = match[1]!;
  return extractBalancedElementFrom(html, match.index, tagName);
}

function extractTableByAttr(html: string, tableName: string): string | null {
  const marker = `data-polaris-table="${tableName}"`;
  const idx = html.indexOf(marker);
  if (idx < 0) return null;
  const openStart = html.lastIndexOf('<table', idx);
  if (openStart < 0) return null;
  return extractBalancedElementFrom(html, openStart, 'table');
}

function extractArticleById(containerHtml: string, entityId: string): string | null {
  const marker = `id="${escapeHtml(entityId)}"`;
  const idx = containerHtml.indexOf(marker);
  if (idx < 0) return null;
  const openStart = containerHtml.lastIndexOf('<article', idx);
  if (openStart < 0) return null;
  const tagEnd = containerHtml.indexOf('>', openStart);
  if (tagEnd < 0 || idx > tagEnd) return null;
  return extractBalancedElementFrom(containerHtml, openStart, 'article');
}

function findStyleBlockFigureHidingReasons(
  html: string,
  svgChain: readonly HtmlElementSnapshot[],
): readonly string[] {
  const reasons: string[] = [];
  const rules = [];
  for (const styleMatch of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/giu)) {
    for (const rule of extractUnconditionalCssHidingRules(styleMatch[1] ?? '', '<style>')) {
      rules.push(rule);
    }
  }
  if (rules.length === 0) return reasons;
  const probeChain: readonly HtmlElementSnapshot[] =
    svgChain.length > 0
      ? svgChain
      : [
          {
            tag: 'section',
            id: undefined,
            classes: [],
            attrs: new Map([['data-polaris-section', 'hierarchy']]),
          },
          { tag: 'figure', id: undefined, classes: [], attrs: new Map() },
          { tag: 'div', id: undefined, classes: ['figure-wrap'], attrs: new Map([['class', 'figure-wrap']]) },
          {
            tag: 'svg',
            id: undefined,
            classes: ['figure-svg'],
            attrs: new Map([
              ['class', 'figure-svg'],
              ['role', 'img'],
            ]),
          },
        ];
  const nodeProbeChain: readonly HtmlElementSnapshot[] = [
    ...probeChain,
    {
      tag: 'g',
      id: undefined,
      classes: [],
      attrs: new Map([
        ['data-band', 'active-goals'],
        ['data-node', 'goal:probe'],
      ]),
    },
  ];
  const hit = findMatchingHidingRule(nodeProbeChain, rules);
  if (hit !== null) {
    reasons.push(`<style> block hides Polaris figure/SVG via selector "${hit.rawSelector}"`);
  }
  return reasons;
}

function makeSnapshot(tag: string, attrs: ReadonlyMap<string, string>): HtmlElementSnapshot {
  const classAttr = attrs.get('class');
  const classes = classAttr === undefined ? [] : classAttr.trim().split(/\s+/u).filter((c) => c.length > 0);
  const idVal = attrs.get('id');
  return {
    tag,
    id: idVal !== undefined && idVal !== '' ? idVal : undefined,
    classes,
    attrs,
  };
}

function collectOpenAncestorsAt(html: string, targetOffset: number): readonly HtmlElementSnapshot[] {
  const stack: HtmlElementSnapshot[] = [];
  let i = 0;
  const limit = Math.min(targetOffset, html.length);
  while (i < limit) {
    const lt = html.indexOf('<', i);
    if (lt < 0 || lt >= limit) break;
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      i = end < 0 ? limit : end + 3;
      continue;
    }
    if (html[lt + 1] === '!' || html[lt + 1] === '?') {
      const gt = html.indexOf('>', lt + 2);
      i = gt < 0 ? limit : gt + 1;
      continue;
    }
    const gt = findTagEnd(html, lt + 1, limit);
    if (gt < 0) break;

    const rawTag = html.slice(lt + 1, gt).trim();
    i = gt + 1;
    if (rawTag.length === 0) continue;

    if (rawTag.startsWith('/')) {
      const closeName = rawTag.slice(1).trim().split(/\s/u)[0]!.toLowerCase();
      for (let idx = stack.length - 1; idx >= 0; idx -= 1) {
        if (stack[idx]!.tag === closeName) {
          stack.length = idx;
          break;
        }
      }
      continue;
    }

    const spaceIdx = rawTag.search(/[\s/]/u);
    const tagName = (spaceIdx < 0 ? rawTag : rawTag.slice(0, spaceIdx)).toLowerCase();
    if (tagName === 'script' || tagName === 'style') {
      const closeRe = new RegExp(`<\\/${tagName}\\s*>`, 'iu');
      closeRe.lastIndex = 0;
      const tail = html.slice(i, limit);
      const closeMatch = closeRe.exec(tail);
      i = closeMatch === null ? limit : i + closeMatch.index + closeMatch[0].length;
      continue;
    }
    const rawAttrs = spaceIdx < 0 ? '' : rawTag.slice(spaceIdx);
    const { attrs, hasTrailingSlash } = parseTagAttributes(rawAttrs);
    if (!hasTrailingSlash && !HTML_VOID_TAGS.has(tagName)) {
      stack.push(makeSnapshot(tagName, attrs));
    }
  }
  return stack;
}

interface IndexedSvgNode {
  readonly html: string;
  readonly hiddenReason: string | null;
}

function indexSvgNodeGroups(svgHtml: string): ReadonlyMap<string, IndexedSvgNode> {
  const nodes = new Map<string, IndexedSvgNode>();
  const stack: {
    readonly tag: string;
    readonly start: number;
    readonly dataNode: string | undefined;
    readonly hiddenReason: string | null;
  }[] = [];
  let i = 0;
  const len = svgHtml.length;

  while (i < len) {
    const lt = svgHtml.indexOf('<', i);
    if (lt < 0) break;
    if (svgHtml.startsWith('<!--', lt)) {
      const end = svgHtml.indexOf('-->', lt + 4);
      i = end < 0 ? len : end + 3;
      continue;
    }
    if (svgHtml[lt + 1] === '!' || svgHtml[lt + 1] === '?') {
      const gt = svgHtml.indexOf('>', lt + 2);
      i = gt < 0 ? len : gt + 1;
      continue;
    }
    const gt = findTagEnd(svgHtml, lt + 1, len);
    if (gt < 0) break;

    const rawTag = svgHtml.slice(lt + 1, gt).trim();
    const tagEnd = gt + 1;
    i = tagEnd;
    if (rawTag.length === 0) continue;

    if (rawTag.startsWith('/')) {
      const closeName = rawTag.slice(1).trim().split(/\s/u)[0]!.toLowerCase();
      for (let idx = stack.length - 1; idx >= 0; idx -= 1) {
        if (stack[idx]!.tag === closeName) {
          const popped = stack[idx]!;
          stack.length = idx;
          if (popped.tag === 'g' && popped.dataNode !== undefined && !nodes.has(popped.dataNode)) {
            nodes.set(popped.dataNode, {
              html: svgHtml.slice(popped.start, tagEnd),
              hiddenReason: popped.hiddenReason,
            });
          }
          break;
        }
      }
      continue;
    }

    const spaceIdx = rawTag.search(/[\s/]/u);
    const tagName = (spaceIdx < 0 ? rawTag : rawTag.slice(0, spaceIdx)).toLowerCase();
    const rawAttrs = spaceIdx < 0 ? '' : rawTag.slice(spaceIdx);
    const { attrs, hasTrailingSlash } = parseTagAttributes(rawAttrs);

    const parentHidden = stack.length > 0 ? stack[stack.length - 1]!.hiddenReason : null;
    const ownHidden =
      tagName === 'template'
        ? 'wrapped inside <template>'
        : tagName === 'defs'
          ? 'wrapped inside <defs>'
          : hasElementDirectHiding(tagName, attrs);
    const hiddenReason = parentHidden ?? ownHidden;
    const dataNode = tagName === 'g' ? attrs.get('data-node') : undefined;

    if (hasTrailingSlash) {
      if (tagName === 'g' && dataNode !== undefined && !nodes.has(dataNode)) {
        nodes.set(dataNode, { html: svgHtml.slice(lt, tagEnd), hiddenReason });
      }
    } else {
      stack.push({ tag: tagName, start: lt, dataNode, hiddenReason });
    }
  }
  return nodes;
}

function indexTableRowsByEntity(tbodyHtml: string): {
  readonly byRowAttr: ReadonlyMap<string, string>;
  readonly byFirstCell: ReadonlyMap<string, string>;
} {
  const byRowAttr = new Map<string, string>();
  const byFirstCell = new Map<string, string>();
  for (const match of tbodyHtml.matchAll(/<tr\b([^>]*)>[\s\S]*?<\/tr>/giu)) {
    const tr = match[0];
    const trAttrs = match[1] ?? '';
    const rowAttrMatch = /\bdata-row-entity\s*=\s*"([^"]+)"/iu.exec(trAttrs);
    if (rowAttrMatch !== null && !byRowAttr.has(rowAttrMatch[1]!)) {
      byRowAttr.set(rowAttrMatch[1]!, tr);
    }
    const firstCell = /<td\b[^>]*>([\s\S]*?)<\/td>/iu.exec(tr)?.[1];
    if (firstCell !== undefined) {
      for (const hrefMatch of firstCell.matchAll(/\bhref\s*=\s*"#([^"]+)"/giu)) {
        const key = hrefMatch[1]!;
        if (!byFirstCell.has(key)) byFirstCell.set(key, tr);
      }
      for (const textMatch of firstCell.matchAll(/>([^<]+)</gu)) {
        const key = textMatch[1]!.trim();
        if (key.startsWith('goal:') && !byFirstCell.has(key)) {
          byFirstCell.set(key, tr);
        }
      }
    }
  }
  return { byRowAttr, byFirstCell };
}

function indexArticlesById(containerHtml: string): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  const stack: { readonly start: number; readonly id: string | undefined }[] = [];
  const tagRe = /<(\/?)article\b([^>]*)>/giu;
  for (;;) {
    const m = tagRe.exec(containerHtml);
    if (m === null) break;
    if (m[1] === '/') {
      const open = stack.pop();
      if (open !== undefined && open.id !== undefined && !map.has(open.id)) {
        map.set(open.id, containerHtml.slice(open.start, m.index + m[0].length));
      }
    } else {
      const idMatch = /\bid\s*=\s*"([^"]+)"/iu.exec(m[2] ?? '');
      stack.push({ start: m.index, id: idMatch?.[1] });
    }
  }
  return map;
}

function hasVisibleSvgRect(groupHtml: string): boolean {
  for (const match of groupHtml.matchAll(/<rect\b([^>]*)\/?>/giu)) {
    const { attrs } = parseTagAttributes(match[1] ?? '');
    if (hasElementDirectHiding('rect', attrs) !== null) continue;
    const widthVal = attrs.get('width');
    const heightVal = attrs.get('height');
    if (widthVal === undefined || heightVal === undefined) continue;
    const w = Number.parseFloat(widthVal);
    const h = Number.parseFloat(heightVal);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return true;
    }
  }
  return false;
}

function extractSvgGroupTextContent(groupHtml: string): string {
  const chunks: string[] = [];
  for (const match of groupHtml.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/giu)) {
    const { attrs } = parseTagAttributes(match[1] ?? '');
    if (hasElementDirectHiding('text', attrs) !== null) continue;
    const inner = match[2]!.replace(/<[^>]+>/gu, '').trim();
    if (inner.length > 0) chunks.push(inner);
  }
  return chunks.join(' ');
}

function htmlContainsText(html: string, text: string): boolean {
  return html.includes(escapeHtml(text)) || html.includes(text);
}

/**
 * Pure verifier for the five Polaris reader questions against a `polaris.json` record
 * and its rendered `polaris/index.html` markup.
 * Test seam: called by renderPolarisPage and directly by unit tests (including Rule-6 mutations).
 */
export function verifyPolarisReaderQuestions(record: SurfaceRecord, html: string): PolarisReaderVerification {
  const checks: PolarisReaderQuestionCheck[] = [];
  const buckets = partitionGoals(record.entities);
  const selectedSvg = selectSvgDisplayEntities(buckets);
  const declaredSourceIds = new Set(record.sources.map((s) => s.id));
  const sourceLocators = new Map(record.sources.map((s) => [s.id, s.locator]));

  // Q1: What is this project for, and what problem does it solve?
  const q1Failures: string[] = [];
  const headlineEl = extractHeadlineElement(html);
  const headlineLabel = normalizeLabel(record.headline.label);
  if (headlineEl === null) {
    q1Failures.push('missing [data-headline] element');
  } else {
    if (!htmlContainsText(headlineEl, record.headline.text)) {
      q1Failures.push('headline text from polaris.json is not rendered inside [data-headline]');
    }
    if (!headlineEl.includes(`class="label ${headlineLabel}"`)) {
      q1Failures.push(`headline epistemic label "${headlineLabel}" is not rendered inside [data-headline]`);
    }
  }
  const headlineSectionSlice = extractSectionSlice(html, 'headline');
  const primaryPurpose = buckets.purposes[0];
  if (primaryPurpose !== undefined) {
    const purposeSectionSlice = extractSectionSlice(html, 'purpose') ?? html;
    if (extractArticleById(purposeSectionSlice, primaryPurpose.id) === null) {
      q1Failures.push(`purpose entity ${primaryPurpose.id} is not rendered as an <article>`);
    }
    const problem = factString(primaryPurpose, 'problem') ?? 'unknown';
    if (problem === 'unknown') {
      if (headlineSectionSlice === null || !headlineSectionSlice.includes('class="label unknown"')) {
        q1Failures.push('problem is unknown but headline/purpose section does not show an explicit unknown label');
      }
    } else if (headlineSectionSlice === null || !htmlContainsText(headlineSectionSlice, problem)) {
      q1Failures.push('stated problem on purpose entity is not rendered in headline/purpose section');
    }
  } else {
    if (record.headline.label !== 'unknown') {
      q1Failures.push('no purpose entity exists, so headline.label must be "unknown"');
    }
    if (!record.headline.reason || headlineSectionSlice === null || !htmlContainsText(headlineSectionSlice, record.headline.reason)) {
      q1Failures.push('missing rendered unknown reason in headline section when project purpose is absent');
    }
  }
  checks.push({
    id: 'Q1',
    question: 'What is this project for, and what problem does it solve?',
    passed: q1Failures.length === 0,
    detail:
      primaryPurpose !== undefined
        ? `Checked [data-headline], purpose (${primaryPurpose.id}), and problem disclosure`
        : 'Checked explicit unknown [data-headline] and reason for unstated purpose',
    failures: q1Failures,
  });

  // Q2: What does the project promise, and what is each goal's standing?
  const q2Failures: string[] = [];
  const svgMatch = /<svg\b([^>]*\brole=["']img["'][^>]*)>[\s\S]*?<\/svg>/iu.exec(html);
  const svgAncestors = svgMatch !== null ? collectOpenAncestorsAt(html, svgMatch.index) : [];
  const svgChain: readonly HtmlElementSnapshot[] =
    svgMatch !== null
      ? [...svgAncestors, makeSnapshot('svg', parseTagAttributes(svgMatch[1] ?? '').attrs)]
      : [];
  for (const styleHideReason of findStyleBlockFigureHidingReasons(html, svgChain)) {
    q2Failures.push(styleHideReason);
  }
  if (svgMatch === null) {
    q2Failures.push('missing accessible inline <svg role="img"> goal hierarchy figure');
  } else {
    const { attrs: svgAttrs } = parseTagAttributes(svgMatch[1] ?? '');
    const svgHiddenReason = hasElementDirectHiding('svg', svgAttrs);
    if (svgHiddenReason !== null) {
      q2Failures.push(`inline <svg> figure is hidden (${svgHiddenReason})`);
    }
    for (const ancestor of svgAncestors) {
      if (ancestor.tag === 'template') {
        q2Failures.push('inline <svg> figure is wrapped inside <template>');
      } else if (ancestor.tag === 'details' && !ancestor.attrs.has('open')) {
        q2Failures.push('inline <svg> figure is inside a closed <details>');
      }
      const ancHidden = hasElementDirectHiding(ancestor.tag, ancestor.attrs);
      if (ancHidden !== null) {
        q2Failures.push(`inline <svg> ancestor <${ancestor.tag}> is hidden (${ancHidden})`);
      }
    }
    const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/iu.exec(svgMatch[0]);
    if (titleMatch === null || titleMatch[1]!.trim().length === 0) {
      q2Failures.push('inline <svg> figure missing non-empty accessible <title>');
    }
    if (/\bid="goal:/iu.test(svgMatch[0])) {
      q2Failures.push('inline <svg> must never carry id="goal:..." attributes');
    }
    const entityById = new Map(record.entities.map((e) => [e.id, e]));
    const indexedNodes = indexSvgNodeGroups(svgMatch[0]);
    for (const displayedId of selectedSvg.displayedIds) {
      const nodeEntry = indexedNodes.get(escapeHtml(displayedId));
      if (nodeEntry === undefined) {
        q2Failures.push(`inline <svg> figure is missing <g data-node="${displayedId}">`);
        continue;
      }
      if (nodeEntry.hiddenReason !== null) {
        q2Failures.push(`inline <svg> node <g data-node="${displayedId}"> is hidden (${nodeEntry.hiddenReason})`);
        continue;
      }
      if (!hasVisibleSvgRect(nodeEntry.html)) {
        q2Failures.push(`inline <svg> node <g data-node="${displayedId}"> is missing visible <rect> geometry`);
      }
      const textContent = extractSvgGroupTextContent(nodeEntry.html);
      if (textContent.length === 0) {
        q2Failures.push(`inline <svg> node <g data-node="${displayedId}"> is missing non-empty <text> label`);
      } else {
        const entity = entityById.get(displayedId);
        if (entity !== undefined) {
          const cleanTitle = entity.title.replace(/\s+/gu, ' ').trim();
          const expectedPrefix = cleanTitle.length <= 27 ? cleanTitle : cleanTitle.slice(0, 27).trimEnd();
          if (expectedPrefix.length > 0 && !htmlContainsText(textContent, expectedPrefix)) {
            q2Failures.push(
              `inline <svg> node <g data-node="${displayedId}"> <text> does not contain goal title prefix "${expectedPrefix}"`,
            );
          }
        }
      }
    }
    if (selectedSvg.omittedCount > 0 && !svgMatch[0].includes(`${selectedSvg.omittedCount} omitted`)) {
      q2Failures.push('inline <svg> figure truncated nodes without disclosing omitted count in <desc>');
    }
  }
  if (record.entities.length > 0) {
    const tableHtml = extractTableByAttr(html, 'goal-hierarchy');
    if (tableHtml === null) {
      q2Failures.push('missing text-equivalent goal hierarchy table');
    } else {
      const tbodyMatch = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/iu.exec(tableHtml);
      const tbodyHtml = tbodyMatch?.[1] ?? '';
      const indexedRows = indexTableRowsByEntity(tbodyHtml);
      for (const entity of record.entities) {
        const escapedId = escapeHtml(entity.id);
        const row = indexedRows.byRowAttr.get(escapedId) ?? indexedRows.byFirstCell.get(escapedId);
        if (row === undefined) {
          q2Failures.push(`goal hierarchy table <tbody> is missing row for entity ${entity.id}`);
          continue;
        }
        const entityKind = goalKindOf(entity);
        const entityStanding = goalStandingOf(entity);
        if (!row.includes(`<td>${escapeHtml(entityKind)}</td>`)) {
          q2Failures.push(`goal hierarchy table row for ${entity.id} is missing kind "${entityKind}"`);
        }
        if (!row.includes(`<td>${escapeHtml(entityStanding)}</td>`)) {
          q2Failures.push(`goal hierarchy table row for ${entity.id} is missing standing "${entityStanding}"`);
        }
      }
    }
  }
  const activeGoalsSlice = extractSectionSlice(html, 'active-goals');
  if (activeGoalsSlice === null) {
    q2Failures.push('missing active-goals section (data-polaris-section="active-goals")');
  } else {
    const activeArticles = indexArticlesById(activeGoalsSlice);
    for (const goal of buckets.activeGoals) {
      const article = activeArticles.get(escapeHtml(goal.id));
      if (article === undefined) {
        q2Failures.push(`active goal ${goal.id} missing <article id="${goal.id}"> inside active-goals section`);
        continue;
      }
      if (!htmlContainsText(article, goal.title)) {
        q2Failures.push(`active goal title for ${goal.id} missing inside its <article>`);
      }
      const statement = factString(goal, 'statement') ?? goal.title;
      if (!htmlContainsText(article, statement)) {
        q2Failures.push(`active goal statement for ${goal.id} missing inside its <article>`);
      }
      const standing = goalStandingOf(goal);
      if (!article.includes(`standing: ${escapeHtml(standing)}`)) {
        q2Failures.push(`standing "${standing}" for active goal ${goal.id} missing inside its <article>`);
      }
    }
    if (
      buckets.activeGoals.length === 0 &&
      !activeGoalsSlice.toLowerCase().includes('no active') &&
      !activeGoalsSlice.includes('class="label unknown"')
    ) {
      q2Failures.push('0 active goals recorded, but active-goals section does not explicitly state absence or unknown');
    }
  }
  checks.push({
    id: 'Q2',
    question: "What does the project promise, and what is each goal's standing?",
    passed: q2Failures.length === 0,
    detail: `Checked ${buckets.activeGoals.length} active goal(s), statements, standings, inline SVG nodes, and text-equivalent table rows`,
    failures: q2Failures,
  });

  // Q3: What does the project refuse to do, and are limits kept apart from promises?
  const q3Failures: string[] = [];
  const activeSlice = extractSectionSlice(html, 'active-goals') ?? '';
  const limitsSlice = extractSectionSlice(html, 'limits');
  const retiredSlice = extractSectionSlice(html, 'retired-goals') ?? '';
  if (limitsSlice === null) {
    q3Failures.push('missing dedicated limits section (data-polaris-section="limits")');
  }
  if (svgMatch !== null && !svgMatch[0].includes('data-band="limits-retired"')) {
    q3Failures.push('inline <svg> figure missing separate data-band="limits-retired" band');
  }
  for (const limit of buckets.limits) {
    if (activeSlice.includes(`id="${escapeHtml(limit.id)}"`)) {
      q3Failures.push(`limit goal ${limit.id} is mixed into active-goals section`);
    }
    if (limitsSlice !== null && !limitsSlice.includes(`id="${escapeHtml(limit.id)}"`)) {
      q3Failures.push(`limit goal ${limit.id} missing from limits section`);
    }
  }
  for (const retired of buckets.retiredGoals) {
    if (activeSlice.includes(`id="${escapeHtml(retired.id)}"`)) {
      q3Failures.push(`retired goal ${retired.id} is mixed into active-goals section`);
    }
    if (!retiredSlice.includes(`id="${escapeHtml(retired.id)}"`)) {
      q3Failures.push(`retired goal ${retired.id} missing from retired-goals section`);
    }
  }
  if (buckets.limits.length === 0) {
    if (limitsSlice !== null && !limitsSlice.includes('class="label unknown"')) {
      q3Failures.push('no limits declared, but limits section lacks explicit unknown label disclosure');
    }
    const hasLimitUnknown = record.unknowns.some((u) => /\b(?:refuse|limits?|out of scope|non-?goals?)\b/iu.test(`${u.question} ${u.reason}`));
    if (!hasLimitUnknown) {
      q3Failures.push('no limits declared, but record.unknowns does not disclose unstated limits');
    }
  }
  checks.push({
    id: 'Q3',
    question: 'What does the project refuse to do, and are limits kept apart from promises?',
    passed: q3Failures.length === 0,
    detail: `Checked separation of ${buckets.limits.length} limit(s) and ${buckets.retiredGoals.length} retired goal(s) from active promises`,
    failures: q3Failures,
  });

  // Q4: Where does every statement come from? (strictly scoped inside each entity's own <article>)
  const q4Failures: string[] = [];
  const sourcesSlice = extractSectionSlice(html, 'sources');
  if (sourcesSlice === null) {
    q4Failures.push('missing source coverage section (data-polaris-section="sources")');
  } else {
    for (const src of record.sources) {
      if (!sourcesSlice.includes(`<code>${escapeHtml(src.id)}</code>`)) {
        q4Failures.push(`declared source ${src.id} missing from sources table`);
      }
    }
  }
  const allArticles = indexArticlesById(html);
  for (const entity of record.entities) {
    const refs = entity.sources ?? [];
    if (entity.label !== 'unknown' && refs.length === 0) {
      q4Failures.push(`entity ${entity.id} has no source references`);
      continue;
    }
    const article = allArticles.get(escapeHtml(entity.id));
    if (article === undefined) {
      q4Failures.push(`entity ${entity.id} missing <article id="${entity.id}"> for source traceability`);
      continue;
    }
    for (const ref of refs) {
      const baseId = ref.split('#')[0] ?? '';
      if (!declaredSourceIds.has(baseId)) {
        q4Failures.push(`entity ${entity.id} references undeclared source ${baseId}`);
      } else {
        const display = formatSourceRefDisplay(ref, sourceLocators);
        if (!htmlContainsText(article, display) && !htmlContainsText(article, ref)) {
          q4Failures.push(`source reference ${ref} for ${entity.id} is not rendered inside its <article>`);
        }
      }
    }
  }
  checks.push({
    id: 'Q4',
    question: 'Where does every statement come from?',
    passed: q4Failures.length === 0,
    detail: `Checked article-scoped source traceability for ${record.entities.length} entity(ies) across ${record.sources.length} declared source(s)`,
    failures: q4Failures,
  });

  // Q5: Where do sources disagree, and what remains unknown?
  const q5Failures: string[] = [];
  const disagreementsSlice = extractSectionSlice(html, 'disagreements');
  const unknownsSlice = extractSectionSlice(html, 'unknowns');
  if (disagreementsSlice === null) {
    q5Failures.push('missing disagreements section (data-polaris-section="disagreements")');
  } else {
    for (const item of record.disagreements) {
      if (!htmlContainsText(disagreementsSlice, item.text)) {
        q5Failures.push(`disagreement text not rendered: ${item.text}`);
      }
      for (const ref of item.sources) {
        const display = formatSourceRefDisplay(ref, sourceLocators);
        if (!htmlContainsText(disagreementsSlice, display) && !htmlContainsText(disagreementsSlice, ref)) {
          q5Failures.push(`disagreement source ref ${ref} not rendered`);
        }
      }
    }
  }
  if (unknownsSlice === null) {
    q5Failures.push('missing unknowns section (data-polaris-section="unknowns")');
  } else {
    if (record.unknowns.length === 0) {
      q5Failures.push('record.unknowns is empty; Polaris must at least disclose what requires Orrery/Trajectory evidence');
    }
    for (const item of record.unknowns) {
      if (!htmlContainsText(unknownsSlice, item.question)) {
        q5Failures.push(`unknown question not rendered: ${item.question}`);
      }
      if (!htmlContainsText(unknownsSlice, item.reason)) {
        q5Failures.push(`unknown reason not rendered: ${item.reason}`);
      }
    }
  }
  checks.push({
    id: 'Q5',
    question: 'Where do sources disagree, and what remains unknown?',
    passed: q5Failures.length === 0,
    detail: `Checked ${record.disagreements.length} disagreement(s) and ${record.unknowns.length} unknown(s) disclosure(s)`,
    failures: q5Failures,
  });

  return {
    passed: checks.every((c) => c.passed),
    checks,
  };
}

/** Read `capture.json`, `polaris.json`, and optional sibling surface files, and write `<out>/polaris/index.html`. */
export function renderPolarisPage(outDir: string): PolarisPageResult | PolarisPageError {
  const loadedCapture = loadValidatedSiteCapture(outDir, undefined, { requireWritable: true });
  if (!loadedCapture.ok) return { ok: false, exitCode: loadedCapture.exitCode, error: loadedCapture.error };
  const { outReal } = loadedCapture;
  const rawCapture = loadedCapture.capture;
  const capture = screenCaptureMetadata(rawCapture).capture;

  const loadedPolaris = readTypedSurfaceRecord(outReal, 'polaris', rawCapture);
  if (loadedPolaris.status !== 'ok') {
    return { ok: false, exitCode: 2, error: loadedPolaris.reason };
  }
  const polaris: SurfaceRecord = screenSurfaceRecord(loadedPolaris.record).record;

  const orreryState = readSiblingSurface(outReal, 'orrery', rawCapture);
  const trajectoryState = readSiblingSurface(outReal, 'trajectory', rawCapture);

  const goalIds = new Set(polaris.entities.map((e) => e.id));
  const goalTitles = new Map(polaris.entities.map((e) => [e.id, e.title]));
  const sourceLocators = new Map(polaris.sources.map((s) => [s.id, s.locator]));

  const partOfLinks: SurfaceLink[] = [];
  const parentLinksByGoal = new Map<string, SurfaceLink[]>();
  const childLinksByGoal = new Map<string, SurfaceLink[]>();
  const primaryParentByGoal = new Map<string, string>();
  for (const link of polaris.links) {
    if (link.relation !== 'part-of') continue;
    if (!goalIds.has(link.from) || !goalIds.has(link.to)) continue;
    partOfLinks.push(link);
    const list = parentLinksByGoal.get(link.from) ?? [];
    list.push(link);
    parentLinksByGoal.set(link.from, list);
    const children = childLinksByGoal.get(link.to) ?? [];
    children.push(link);
    childLinksByGoal.set(link.to, children);
    if (!primaryParentByGoal.has(link.from)) {
      primaryParentByGoal.set(link.from, link.to);
    }
  }

  const partTitles = new Map<string, string>();
  const realizesByGoal = new Map<string, SurfaceLink[]>();
  let incomingRealizes = 0;
  if (orreryState.record !== null) {
    const partIds = new Set<string>();
    for (const part of orreryState.record.entities) {
      partIds.add(part.id);
      partTitles.set(part.id, part.title);
    }
    for (const link of orreryState.record.links) {
      if (link.relation !== 'realizes') continue;
      if (!partIds.has(link.from) || !goalIds.has(link.to)) continue;
      const list = realizesByGoal.get(link.to) ?? [];
      list.push(link);
      realizesByGoal.set(link.to, list);
      incomingRealizes += 1;
    }
  }

  const workMeta = new Map<string, { readonly title: string; readonly state: string }>();
  const servesByGoal = new Map<string, SurfaceLink[]>();
  let incomingServes = 0;
  if (trajectoryState.record !== null) {
    const workIds = new Set<string>();
    for (const work of trajectoryState.record.entities) {
      workIds.add(work.id);
      workMeta.set(work.id, {
        title: work.title,
        state: factString(work, 'state') ?? 'unknown',
      });
    }
    for (const link of trajectoryState.record.links) {
      if (link.relation !== 'serves') continue;
      if (!workIds.has(link.from) || !goalIds.has(link.to)) continue;
      const list = servesByGoal.get(link.to) ?? [];
      list.push(link);
      servesByGoal.set(link.to, list);
      incomingServes += 1;
    }
  }

  const polarisObserved = hasReadSource(polaris);
  const buckets = partitionGoals(polaris.entities);
  const headlineLabel = normalizeLabel(polaris.headline.label);
  const primaryPurpose = buckets.purposes[0];
  const primaryProblem = primaryPurpose !== undefined ? factString(primaryPurpose, 'problem') ?? 'unknown' : 'unknown';

  const purposeBoxHtml =
    primaryPurpose !== undefined
      ? `<p>${escapeHtml(factString(primaryPurpose, 'statement') ?? primaryPurpose.title)} <a href="#${escapeHtml(primaryPurpose.id)}">Details</a></p>`
      : `<p><span class="label unknown">unknown</span> — ${escapeHtml(polaris.headline.reason ?? 'No inspected source declares an overall project purpose.')}</p>`;

  const problemBoxHtml =
    primaryPurpose === undefined
      ? '<p><span class="label unknown">unknown</span> — Cannot determine the motivating problem without a stated purpose.</p>'
      : primaryProblem === 'unknown'
        ? '<p><span class="label unknown">unknown</span> — No inspected source explicitly states the problem behind this purpose.</p>'
        : `<p>${escapeHtml(primaryProblem)}</p>`;

  const headlineReasonHtml =
    headlineLabel === 'unknown' && polaris.headline.reason
      ? `<p class="muted">${escapeHtml(polaris.headline.reason)}</p>`
      : '';

  const orreryUnavailableReason = formatSiblingUnavailableReason('Orrery', orreryState);
  const trajectoryUnavailableReason = formatSiblingUnavailableReason('Trajectory', trajectoryState, {
    requireOpenWork: true,
  });

  const renderArticle = (entity: SurfaceEntity): string =>
    renderGoalArticle({
      entity,
      sourceLocators,
      parentLinks: parentLinksByGoal.get(entity.id) ?? [],
      childLinks: childLinksByGoal.get(entity.id) ?? [],
      goalTitles,
      realizesLinks: realizesByGoal.get(entity.id) ?? [],
      servesLinks: servesByGoal.get(entity.id) ?? [],
      partTitles,
      workMeta,
      orreryObserved: orreryState.observed,
      orreryUnavailableReason,
      trajectoryObserved: trajectoryState.observed,
      trajectoryOpenWorkObserved: trajectoryState.openWorkObserved,
      trajectoryUnavailableReason,
    });

  const companions = detectSiteCompanions(outReal);
  const companionBannerHtml =
    companions.polarisFolio !== null ? renderInteractiveCompanionBanner(companions.polarisFolio) : '';

  const supplementLinked = hasExplanationSupplement(outReal);
  const supplementHtml = supplementLinked
    ? `<aside class="polaris-supplement" aria-label="Opt-in Polaris code explanation supplement">
      <p><strong>Opt-in supplement:</strong> A separate checked-citation <a href="explanation/index.html">code explanation site</a> is available alongside this page. It is an opt-in supplement and does not supply <code>data/polaris.json</code> goals.</p>
    </aside>`
    : '';

  const { svgHtml, omittedCount } = renderHierarchySvg(
    capture.project.name,
    buckets,
    partOfLinks,
    polarisObserved,
  );
  const figureCaption = omittedCount > 0
    ? `Hierarchy from project purpose to active promises, with limits and retired goals visually separated in their own band (${omittedCount} additional goal(s) omitted from the diagram; all goals appear in the table below).`
    : 'Hierarchy from project purpose to active promises, with limits and retired goals visually separated in their own band.';

  const activeHeadingCount = polarisObserved ? String(buckets.activeGoals.length) : '<span class="label unknown">unknown</span>';
  const limitsHeadingCount = polarisObserved ? String(buckets.limits.length) : '<span class="label unknown">unknown</span>';

  const bodyHtml = `    <section class="headline-panel" data-polaris-section="headline" aria-labelledby="polaris-heading">
      <h1 id="polaris-heading">${escapeHtml(capture.project.name)} — Polaris (Desired State)</h1>
      <p class="headline-question">What is this project meant to become, and why?</p>
      <p class="headline-answer" data-headline>${escapeHtml(polaris.headline.text)} <span class="label ${headlineLabel}">${headlineLabel}</span></p>
      ${headlineReasonHtml}
      <div class="polaris-purpose-grid">
        <div class="polaris-purpose-box">
          <h2>Purpose</h2>
          ${purposeBoxHtml}
        </div>
        <div class="polaris-purpose-box">
          <h2>Problem</h2>
          ${problemBoxHtml}
        </div>
      </div>
    </section>

    ${companionBannerHtml}

    ${supplementHtml}

    <section data-polaris-section="hierarchy" aria-labelledby="hierarchy-heading">
      <h2 id="hierarchy-heading">How the goals fit together</h2>
      <figure>
        ${renderFigureWrap(svgHtml, 'Polaris goal hierarchy diagram')}
        <figcaption>${escapeHtml(figureCaption)}</figcaption>
      </figure>
      <h3>Goal hierarchy (text equivalent)</h3>
      ${renderHierarchyTable({
        polaris,
        parentByGoal: primaryParentByGoal,
        realizesByGoal,
        servesByGoal,
        orreryObserved: orreryState.observed,
        trajectoryOpenWorkObserved: trajectoryState.openWorkObserved,
      })}
    </section>

    ${
      buckets.purposes.length > 0
        ? `<section data-polaris-section="purpose" aria-labelledby="purpose-entities-heading">
      <h2 id="purpose-entities-heading">Declared purpose</h2>
      ${buckets.purposes.map(renderArticle).join('\n      ')}
    </section>`
        : ''
    }

    <section data-polaris-section="active-goals" aria-labelledby="active-goals-heading">
      <h2 id="active-goals-heading">Active goals (${activeHeadingCount})</h2>
      ${
        buckets.activeGoals.length > 0
          ? buckets.activeGoals.map(renderArticle).join('\n      ')
          : polarisObserved
            ? '<p class="muted">No active outcome or capability goals were recorded from the inspected sources.</p>'
            : '<p class="muted"><span class="label unknown">unknown</span> — No Polaris sources were read, so active goals could not be observed.</p>'
      }
    </section>

    <section class="polaris-limits-section" data-polaris-section="limits" aria-labelledby="limits-heading">
      <h2 id="limits-heading">Limits — what this project will not do (${limitsHeadingCount})</h2>
      <p class="muted">Limits are listed apart from active promises and are never counted as unrealized goal gaps.</p>
      ${
        buckets.limits.length > 0
          ? buckets.limits.map(renderArticle).join('\n      ')
          : '<p><span class="label unknown">unknown</span> — No inspected source declared explicit non-goals, prohibitions, or limits.</p>'
      }
    </section>

    ${
      buckets.retiredGoals.length > 0
        ? `<section class="apart-section" data-polaris-section="retired-goals" aria-labelledby="retired-heading">
      <h2 id="retired-heading">Retired goals (${buckets.retiredGoals.length})</h2>
      <p class="muted">Retired goals are kept apart from active promises and do not count toward active goal gaps.</p>
      ${buckets.retiredGoals.map(renderArticle).join('\n      ')}
    </section>`
        : ''
    }

    ${
      buckets.otherGoals.length > 0
        ? `<section class="apart-section" data-polaris-section="other-goals" aria-labelledby="other-goals-heading">
      <h2 id="other-goals-heading">Other unclassified goals (${buckets.otherGoals.length})</h2>
      <p class="muted">Entities without a recognized active promise kind are kept apart from active goals.</p>
      ${buckets.otherGoals.map(renderArticle).join('\n      ')}
    </section>`
        : ''
    }

    <section data-polaris-section="disagreements" aria-labelledby="disagreements-heading">
      <h2 id="disagreements-heading">Disagreements between sources</h2>
      ${renderDisagreementsSection(polaris, 'No disagreements were recorded between the inspected sources.')}
    </section>

    <section data-polaris-section="unknowns" aria-labelledby="unknowns-heading">
      <h2 id="unknowns-heading">What this page does not know</h2>
      ${renderUnknownsSection(polaris, 'No unknowns recorded.')}
    </section>

    <section data-polaris-section="sources" aria-labelledby="sources-heading">
      <h2 id="sources-heading">Source coverage</h2>
      ${renderSourcesSection(polaris, 'data-polaris-table="sources"')}
    </section>`;

  const html = renderPageShell({
    capture,
    page: 'polaris',
    title: `${capture.project.name} — Polaris`,
    assetPrefix: '..',
    bodyHtml,
    extraHeadHtml: POLARIS_PAGE_STYLE,
    companions,
  });

  const readerQuestions = verifyPolarisReaderQuestions(polaris, html);
  const pagePath = path.join(outReal, 'polaris', 'index.html');
  writeSiteFileAtomic(outReal, 'polaris/index.html', html);

  return {
    ok: true,
    outDir: outReal,
    pagePath,
    entitiesRendered: polaris.entities.length,
    incomingRealizes,
    incomingServes,
    supplementLinked,
    readerQuestions,
  };
}
