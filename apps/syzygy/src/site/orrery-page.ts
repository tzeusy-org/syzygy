// `syzygy site orrery page`: renders `<out>/orrery/index.html` from `data/orrery.json`
// plus optional `data/polaris.json` and `data/trajectory.json` siblings.
// Deterministic spatial SVG map grouped by active goal / Shared / No goal recorded,
// neutral monochromatic counted-line shading + distinct Unknown look (zero red/amber/green
// health colors on part tiles), paired text-equivalent table, zero network loads.
import * as path from 'node:path';
import { detectSiteCompanions, renderInteractiveCompanionBanner } from './companions.js';
import {
  hasReadSource,
  isActiveGoal,
  loadValidatedSiteCapture,
  unwrapFact,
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

export interface OrreryPageResult {
  readonly ok: true;
  readonly outDir: string;
  readonly pagePath: string;
  readonly partsRendered: number;
  readonly mapGroupsRendered: number;
  readonly incomingTouches: number;
  readonly cityLinked: boolean;
}

interface OrreryPageError {
  readonly ok: false;
  readonly exitCode?: 1 | 2;
  readonly error: string;
}

interface GoalMapEntry {
  readonly id: string;
  readonly goalId: string;
  readonly label: string;
  readonly goalHref: string;
}

interface MapGroup {
  readonly id: string;
  readonly label: string;
  readonly kind: 'goal' | 'shared' | 'unlinked' | 'unknown';
  readonly goalHref?: string;
  readonly emptyNote?: string;
  readonly sharedOnlyGoals?: readonly GoalMapEntry[];
  readonly parts: readonly SurfaceEntity[];
}

const ORRERY_LINK_FOLD_THRESHOLD = 5;

interface ShadeStyle {
  readonly fill: string;
  readonly stroke: string;
  readonly text: string;
  readonly subtext: string;
  readonly isUnknown: boolean;
}

// Neutral monochromatic slate ramp for counted lines (WCAG 2.2 AA >= 4.5:1 text contrast).
// Never use red/amber/green health colors on part tiles.
const LINE_SHADE_RAMP: readonly ShadeStyle[] = [
  { fill: '#f1f5f9', stroke: '#64748b', text: '#14191f', subtext: '#334155', isUnknown: false },
  { fill: '#e2e8f0', stroke: '#64748b', text: '#14191f', subtext: '#334155', isUnknown: false },
  { fill: '#cbd5e1', stroke: '#475569', text: '#14191f', subtext: '#1e293b', isUnknown: false },
  { fill: '#94a3b8', stroke: '#334155', text: '#14191f', subtext: '#0f172a', isUnknown: false },
  { fill: '#64748b', stroke: '#1e293b', text: '#ffffff', subtext: '#f8fafc', isUnknown: false },
];

const UNKNOWN_LINES_SHADE: ShadeStyle = {
  fill: 'url(#orrery-unknown-hatch)',
  stroke: '#92400e',
  text: '#78350f',
  subtext: '#78350f',
  isUnknown: true,
};

const ORRERY_PAGE_STYLE = `<style>
.orrery-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem 0.9rem;
  margin: 0.65rem 0 0.25rem;
  padding: 0.5rem 0.7rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  font-size: 0.84rem;
}
.orrery-legend-title {
  font-weight: 700;
  color: var(--text-primary);
}
.orrery-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--text-primary);
}
.orrery-swatch {
  display: inline-block;
  width: 1.05rem;
  height: 1.05rem;
  border-radius: 3px;
  border: 1.5px solid #475569;
  flex-shrink: 0;
}
.orrery-swatch-unknown {
  background: repeating-linear-gradient(
    -45deg,
    #fef3c7,
    #fef3c7 4px,
    #fde68a 4px,
    #fde68a 8px
  );
  border: 1.5px dashed #92400e;
}
.orrery-tile-link,
.orrery-goal-link,
.orrery-group-link {
  cursor: pointer;
  text-decoration: none;
}
.orrery-tile-link:hover .orrery-tile-rect,
.orrery-tile-link:focus-visible .orrery-tile-rect {
  stroke: var(--link-color);
  stroke-width: 2.5;
}
.orrery-goal-link:hover .orrery-goal-pill-rect,
.orrery-goal-link:focus-visible .orrery-goal-pill-rect,
.orrery-goal-link:hover .orrery-empty-goal-rect,
.orrery-goal-link:focus-visible .orrery-empty-goal-rect {
  stroke: var(--link-color);
  stroke-width: 2;
}
.orrery-group-link:hover text,
.orrery-group-link:focus-visible text {
  text-decoration: underline;
}
.orrery-part-card {
  padding: 0.7rem 0.9rem;
  margin-bottom: 0.65rem;
}
.orrery-part-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.55rem;
  margin-bottom: 0.35rem;
}
.orrery-part-head h3 {
  margin: 0;
  font-size: 1rem;
}
.orrery-part-summary {
  margin: 0 0 0.45rem;
  font-size: 0.88rem;
  line-height: 1.45;
}
.orrery-part-sources {
  font-size: 0.84rem;
}
.orrery-facts-strip {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.5rem;
  margin: 0;
  padding: 0;
}
.orrery-fact-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.16rem 0.5rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  font-size: 0.82rem;
  color: var(--text-primary);
}
.orrery-fact-key {
  font-weight: 700;
  color: var(--text-secondary);
}
.orrery-links-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.45rem 0.9rem;
  margin-top: 0.5rem;
  padding-top: 0.45rem;
  border-top: 1px solid var(--border-color);
}
@media (min-width: 48rem) {
  .orrery-links-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.orrery-links-cell {
  min-width: 0;
}
.orrery-links-cell h4 {
  font-size: 0.84rem;
  margin: 0 0 0.2rem;
  color: var(--text-secondary);
}
.orrery-links-cell .muted {
  margin: 0;
  font-size: 0.84rem;
}
.orrery-links-cell .link-list {
  margin: 0.15rem 0 0;
  padding-left: 1.1rem;
  font-size: 0.84rem;
}
.orrery-links-cell .link-list li {
  margin: 0.15rem 0;
}
.orrery-links-cell .folded-links {
  margin-top: 0.15rem;
  padding-top: 0.15rem;
  border-top: none;
  font-size: 0.84rem;
}
</style>`;

function factInteger(entity: SurfaceEntity, key: string): number | 'unknown' {
  const val = unwrapFact(entity.facts[key]);
  if (typeof val === 'number' && Number.isSafeInteger(val) && val >= 0) return val;
  return 'unknown';
}

function factTests(entity: SurfaceEntity): boolean | 'unknown' {
  const val = unwrapFact(entity.facts['tests']);
  if (typeof val === 'boolean') return val;
  return 'unknown';
}

function renderIntOrUnknown(value: number | 'unknown'): string {
  if (value === 'unknown') return '<span class="label unknown">unknown</span>';
  return String(value);
}

function renderStringOrUnknown(value: string): string {
  if (value === 'unknown') return '<span class="label unknown">unknown</span>';
  return escapeHtml(value);
}

function renderTestsCell(value: boolean | 'unknown', detailed: boolean): string {
  if (value === true) {
    return detailed ? 'present (presence is not passing)' : 'present';
  }
  if (value === false) return 'none found';
  return '<span class="label unknown">unknown</span>';
}

function shadeForLines(lines: number | 'unknown', maxLines: number): ShadeStyle {
  if (lines === 'unknown') return UNKNOWN_LINES_SHADE;
  if (lines === 0 || maxLines <= 0) return LINE_SHADE_RAMP[0]!;
  const ratio = lines / maxLines;
  if (ratio <= 0.25) return LINE_SHADE_RAMP[1]!;
  if (ratio <= 0.5) return LINE_SHADE_RAMP[2]!;
  if (ratio <= 0.75) return LINE_SHADE_RAMP[3]!;
  return LINE_SHADE_RAMP[4]!;
}

function buildDeterministicMapGroups(params: {
  readonly sortedParts: readonly SurfaceEntity[];
  readonly goalsSurface: SurfaceRecord | null;
  readonly goalsObserved: boolean;
  readonly realizedActiveGoalsByPart: ReadonlyMap<string, readonly string[]>;
}): {
  readonly groups: readonly MapGroup[];
  readonly sharedOnlyGoals: readonly GoalMapEntry[];
  readonly unrealizedGoals: readonly GoalMapEntry[];
  readonly groupLabelByPart: ReadonlyMap<string, string>;
} {
  const { sortedParts, goalsSurface, goalsObserved, realizedActiveGoalsByPart } = params;
  const groupLabelByPart = new Map<string, string>();

  if (goalsSurface === null || !goalsObserved) {
    for (const part of sortedParts) {
      groupLabelByPart.set(part.id, 'Goal mapping unknown');
    }
    return {
      groups: [
        {
          id: 'group:unknown',
          label: 'Goal mapping unknown',
          kind: 'unknown',
          emptyNote: 'No parts recorded.',
          parts: sortedParts,
        },
      ],
      sharedOnlyGoals: [],
      unrealizedGoals: [],
      groupLabelByPart,
    };
  }

  const activeGoals = goalsSurface.entities
    .filter(isActiveGoal)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const exclusiveByGoal = new Map<string, SurfaceEntity[]>();
  const totalByGoal = new Map<string, number>();
  for (const goal of activeGoals) {
    exclusiveByGoal.set(goal.id, []);
    totalByGoal.set(goal.id, 0);
  }

  const sharedParts: SurfaceEntity[] = [];
  const unlinkedParts: SurfaceEntity[] = [];

  for (const part of sortedParts) {
    const goals = realizedActiveGoalsByPart.get(part.id) ?? [];
    for (const goalId of goals) {
      totalByGoal.set(goalId, (totalByGoal.get(goalId) ?? 0) + 1);
    }
    if (goals.length === 1) {
      const onlyGoalId = goals[0]!;
      const bucket = exclusiveByGoal.get(onlyGoalId);
      if (bucket !== undefined) {
        bucket.push(part);
      } else {
        unlinkedParts.push(part);
        groupLabelByPart.set(part.id, 'No goal recorded');
      }
    } else if (goals.length >= 2) {
      sharedParts.push(part);
      groupLabelByPart.set(part.id, 'Shared');
    } else {
      unlinkedParts.push(part);
      groupLabelByPart.set(part.id, 'No goal recorded');
    }
  }

  // Tier 1: populated exclusive-goal groups (sorted by goal.id).
  // Partition non-exclusive active goals into shared-only (rendered compactly inside Shared)
  // vs unrealized (rendered in a dashed bottom band so zero gaps are ever hidden).
  const groups: MapGroup[] = [];
  const sharedOnlyGoals: GoalMapEntry[] = [];
  const unrealizedGoals: GoalMapEntry[] = [];

  for (const goal of activeGoals) {
    const exclusive = exclusiveByGoal.get(goal.id) ?? [];
    const totalRealizing = totalByGoal.get(goal.id) ?? 0;
    const label = `${goal.title} (${goal.id})`;
    const goalHref = `../polaris/index.html#${goal.id}`;

    if (exclusive.length > 0) {
      for (const part of exclusive) {
        groupLabelByPart.set(part.id, label);
      }
      groups.push({
        id: `group:${goal.id}`,
        label,
        kind: 'goal',
        goalHref,
        parts: exclusive,
      });
    } else if (totalRealizing > 0) {
      sharedOnlyGoals.push({
        id: `group:${goal.id}`,
        goalId: goal.id,
        label,
        goalHref,
      });
    } else {
      unrealizedGoals.push({
        id: `group:${goal.id}`,
        goalId: goal.id,
        label,
        goalHref,
      });
    }
  }

  // Tier 2: Shared parts (with shared-only active goals listed compactly inside the bottom of Shared).
  if (sharedParts.length > 0) {
    groups.push({
      id: 'group:shared',
      label: 'Shared',
      kind: 'shared',
      sharedOnlyGoals,
      parts: sharedParts,
    });
  }

  // Tier 3: Parts with no active goal recorded.
  if (unlinkedParts.length > 0 || (groups.length === 0 && unrealizedGoals.length === 0)) {
    groups.push({
      id: 'group:no-goal',
      label: 'No goal recorded',
      kind: 'unlinked',
      emptyNote: 'No parts recorded.',
      parts: unlinkedParts,
    });
  }

  return { groups, sharedOnlyGoals, unrealizedGoals, groupLabelByPart };
}

function renderSpatialMapSvg(params: {
  readonly projectName: string;
  readonly groups: readonly MapGroup[];
  readonly sharedOnlyGoals: readonly GoalMapEntry[];
  readonly unrealizedGoals: readonly GoalMapEntry[];
  readonly maxLines: number;
}): string {
  const { projectName, groups, sharedOnlyGoals, unrealizedGoals, maxLines } = params;
  const svgW = 920;
  const outerPadX = 20;
  const outerPadY = 18;
  const groupW = svgW - outerPadX * 2;
  const groupPadX = 14;
  const innerW = groupW - groupPadX * 2;
  const groupHeaderH = 28;
  const groupPadBottom = 14;
  const groupGapY = 14;
  const tileCols = 3;
  const tileW = 272;
  const tileH = 58;
  const tileGapX = 18;
  const tileGapY = 12;
  const emptyBoxH = 40;

  // Compact 2-column pill grid for shared-only goals inside `group:shared`.
  const pillCols = 2;
  const pillGapX = 12;
  const pillGapY = 6;
  const pillW = Math.floor((innerW - pillGapX) / pillCols);
  const pillH = 26;
  const sharedDividerGapTop = 10;
  const sharedSectionHeaderH = 24;

  // Compact 2-column dashed grid for unrealized active goals at the bottom.
  const emptyGoalCols = 2;
  const emptyGoalGapX = 12;
  const emptyGoalGapY = 10;
  const emptyGoalBoxW = Math.floor((innerW - emptyGoalGapX) / emptyGoalCols);
  const emptyGoalBoxH = 46;

  let cursorY = outerPadY;
  const groupMarkup: string[] = [];

  for (const group of groups) {
    const rows = group.parts.length === 0 ? 0 : Math.ceil(group.parts.length / tileCols);
    const partsBodyH =
      rows === 0 ? emptyBoxH : rows * tileH + Math.max(0, rows - 1) * tileGapY;
    const inlineSharedGoals = group.kind === 'shared' ? (group.sharedOnlyGoals ?? []) : [];
    const pillRows =
      inlineSharedGoals.length > 0 ? Math.ceil(inlineSharedGoals.length / pillCols) : 0;
    const sharedGoalsExtraH =
      pillRows > 0
        ? sharedDividerGapTop + sharedSectionHeaderH + pillRows * pillH + Math.max(0, pillRows - 1) * pillGapY
        : 0;
    const groupH = groupHeaderH + partsBodyH + sharedGoalsExtraH + groupPadBottom;

    const borderStroke =
      group.kind === 'unknown' ? '#92400e' : group.kind === 'unlinked' ? '#64748b' : '#475569';
    const borderDash =
      group.kind === 'unknown' || group.parts.length === 0 ? ' stroke-dasharray="6 4"' : '';
    const groupBg = group.kind === 'unknown' ? '#fffbeb' : '#ffffff';

    const innerParts: string[] = [];
    if (group.parts.length === 0) {
      const noteText = group.emptyNote ?? 'No part recorded realizing this goal';
      innerParts.push(
        `<rect x="${outerPadX + groupPadX}" y="${cursorY + groupHeaderH}" width="${innerW}" height="${emptyBoxH}" rx="5" fill="#f8fafc" stroke="#94a3b8" stroke-dasharray="4 3"/>` +
          `<text x="${Math.round(svgW / 2)}" y="${cursorY + groupHeaderH + 24}" text-anchor="middle" font-size="12" font-family="ui-sans-serif, system-ui, sans-serif" fill="#475569">${escapeHtml(noteText)}</text>`,
      );
    } else {
      for (let i = 0; i < group.parts.length; i += 1) {
        const part = group.parts[i]!;
        const col = i % tileCols;
        const row = Math.floor(i / tileCols);
        const x = outerPadX + groupPadX + col * (tileW + tileGapX);
        const y = cursorY + groupHeaderH + row * (tileH + tileGapY);

        const lines = factInteger(part, 'lines');
        const files = factInteger(part, 'files');
        const kind = factString(part, 'kind', 'unknown');
        const shade = shadeForLines(lines, maxLines);

        const filesLabel = files === 'unknown' ? 'unknown files' : `${files} ${files === 1 ? 'file' : 'files'}`;
        const linesLabel = lines === 'unknown' ? 'unknown lines' : `${lines} ${lines === 1 ? 'line' : 'lines'}`;
        const dashAttr = shade.isUnknown ? ' stroke-dasharray="4 3"' : '';

        // NEVER emit id="part:..." inside <svg> (Check 4 requires each entity ID exactly once on its owning element).
        innerParts.push(
          `<g data-part-id="${escapeHtml(part.id)}" data-lines="${lines === 'unknown' ? 'unknown' : String(lines)}">` +
            `<a class="orrery-tile-link" href="#${escapeHtml(part.id)}">` +
            `<rect class="orrery-tile-rect" x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="5" fill="${shade.fill}" stroke="${shade.stroke}" stroke-width="1.5"${dashAttr}/>` +
            `<text x="${x + 10}" y="${y + 18}" font-size="11.5" font-weight="700" font-family="ui-monospace, SFMono-Regular, monospace" fill="${shade.text}">${escapeHtml(truncateSvgText(part.id, 34))}</text>` +
            `<text x="${x + 10}" y="${y + 34}" font-size="11" font-family="ui-sans-serif, system-ui, sans-serif" fill="${shade.text}">${escapeHtml(truncateSvgText(`${kind} · ${filesLabel}`, 38))}</text>` +
            `<text x="${x + 10}" y="${y + 49}" font-size="11" font-weight="600" font-family="ui-sans-serif, system-ui, sans-serif" fill="${shade.subtext}">${escapeHtml(linesLabel)}</text>` +
            `</a>` +
            `</g>`,
        );
      }
    }

    if (inlineSharedGoals.length > 0) {
      const dividerY = cursorY + groupHeaderH + partsBodyH + sharedDividerGapTop;
      const pillsStartY = dividerY + sharedSectionHeaderH;
      innerParts.push(
        `<line x1="${outerPadX + groupPadX}" y1="${dividerY}" x2="${outerPadX + groupW - groupPadX}" y2="${dividerY}" stroke="#cbd5e1" stroke-width="1"/>` +
          `<text x="${outerPadX + groupPadX}" y="${dividerY + 17}" font-size="11.5" font-weight="700" font-family="ui-sans-serif, system-ui, sans-serif" fill="#334155">Shared-only goals (${inlineSharedGoals.length}):</text>`,
      );
      for (let i = 0; i < inlineSharedGoals.length; i += 1) {
        const goal = inlineSharedGoals[i]!;
        const col = i % pillCols;
        const row = Math.floor(i / pillCols);
        const px = outerPadX + groupPadX + col * (pillW + pillGapX);
        const py = pillsStartY + row * (pillH + pillGapY);
        innerParts.push(
          `<g data-group-id="${escapeHtml(goal.id)}" data-group-kind="goal-shared-only">` +
            `<a class="orrery-goal-link" href="${escapeHtml(goal.goalHref)}">` +
            `<rect class="orrery-goal-pill-rect" x="${px}" y="${py}" width="${pillW}" height="${pillH}" rx="13" fill="#f1f5f9" stroke="#94a3b8" stroke-width="1"/>` +
            `<text x="${px + 12}" y="${py + 17}" font-size="11" font-weight="600" font-family="ui-sans-serif, system-ui, sans-serif" fill="#1e293b">${escapeHtml(truncateSvgText(goal.label, 58))}</text>` +
            `</a>` +
            `</g>`,
        );
      }
    }

    const partsSummary = `${group.parts.length} ${group.parts.length === 1 ? 'part' : 'parts'}`;
    const headerMeta =
      inlineSharedGoals.length > 0
        ? `${group.label} — ${partsSummary} · ${inlineSharedGoals.length} shared-only ${inlineSharedGoals.length === 1 ? 'goal' : 'goals'}`
        : `${group.label} — ${partsSummary}`;
    const headerTextEl =
      group.goalHref !== undefined
        ? `<a class="orrery-group-link" href="${escapeHtml(group.goalHref)}"><text x="${outerPadX + groupPadX}" y="${cursorY + 19}" font-size="12.5" font-weight="700" font-family="ui-sans-serif, system-ui, sans-serif" fill="#0b4f8c">${escapeHtml(truncateSvgText(headerMeta, 96))}</text></a>`
        : `<text x="${outerPadX + groupPadX}" y="${cursorY + 19}" font-size="12.5" font-weight="700" font-family="ui-sans-serif, system-ui, sans-serif" fill="#14191f">${escapeHtml(truncateSvgText(headerMeta, 96))}</text>`;

    groupMarkup.push(
      `<g data-group-id="${escapeHtml(group.id)}" data-group-kind="${escapeHtml(group.kind)}">` +
        `<rect x="${outerPadX}" y="${cursorY}" width="${groupW}" height="${groupH}" rx="8" fill="${groupBg}" stroke="${borderStroke}" stroke-width="1.5"${borderDash}/>` +
        `${headerTextEl}` +
        `${innerParts.join('')}` +
        `</g>`,
    );

    cursorY += groupH + groupGapY;
  }

  // Tier 4: Unrealized active goals (`totalRealizing === 0`, true `goals-without-parts` gaps).
  if (unrealizedGoals.length > 0) {
    const emptyRows = Math.ceil(unrealizedGoals.length / emptyGoalCols);
    const bodyH = emptyRows * emptyGoalBoxH + Math.max(0, emptyRows - 1) * emptyGoalGapY;
    const boxH = groupHeaderH + bodyH + groupPadBottom;
    const innerBoxes: string[] = [];

    for (let i = 0; i < unrealizedGoals.length; i += 1) {
      const goal = unrealizedGoals[i]!;
      const col = i % emptyGoalCols;
      const row = Math.floor(i / emptyGoalCols);
      const bx = outerPadX + groupPadX + col * (emptyGoalBoxW + emptyGoalGapX);
      const by = cursorY + groupHeaderH + row * (emptyGoalBoxH + emptyGoalGapY);
      innerBoxes.push(
        `<g data-group-id="${escapeHtml(goal.id)}" data-group-kind="goal-empty">` +
          `<a class="orrery-goal-link" href="${escapeHtml(goal.goalHref)}">` +
          `<rect class="orrery-empty-goal-rect" x="${bx}" y="${by}" width="${emptyGoalBoxW}" height="${emptyGoalBoxH}" rx="5" fill="#ffffff" stroke="#94a3b8" stroke-width="1.25" stroke-dasharray="4 3"/>` +
          `<text x="${bx + 10}" y="${by + 18}" font-size="11.5" font-weight="700" font-family="ui-sans-serif, system-ui, sans-serif" fill="#14191f">${escapeHtml(truncateSvgText(goal.label, 54))}</text>` +
          `<text x="${bx + 10}" y="${by + 36}" font-size="11" font-family="ui-sans-serif, system-ui, sans-serif" fill="#475569">No part recorded realizing this goal</text>` +
          `</a>` +
          `</g>`,
      );
    }

    const unrealizedHeader = `Active goals with no recorded part — ${unrealizedGoals.length} ${unrealizedGoals.length === 1 ? 'goal' : 'goals'}`;
    groupMarkup.push(
      `<g data-map-section="unrealized-goals">` +
        `<rect x="${outerPadX}" y="${cursorY}" width="${groupW}" height="${boxH}" rx="8" fill="#f8fafc" stroke="#64748b" stroke-width="1.5" stroke-dasharray="6 4"/>` +
        `<text x="${outerPadX + groupPadX}" y="${cursorY + 19}" font-size="12.5" font-weight="700" font-family="ui-sans-serif, system-ui, sans-serif" fill="#14191f">${escapeHtml(unrealizedHeader)}</text>` +
        `${innerBoxes.join('')}` +
        `</g>`,
    );

    cursorY += boxH + groupGapY;
  }

  const totalH = Math.max(120, cursorY + 4);
  const totalParts = groups.reduce((sum, g) => sum + g.parts.length, 0);
  const titleText = `${projectName} Orrery spatial map`;
  const descParts = [
    `${totalParts} part(s) across ${groups.length} deterministic group(s)`,
    ...(sharedOnlyGoals.length > 0 ? [`${sharedOnlyGoals.length} shared-only active goal(s)`] : []),
    ...(unrealizedGoals.length > 0 ? [`${unrealizedGoals.length} active goal(s) with no recorded part`] : []),
  ];
  const descText = `${descParts.join(', ')}, shaded solely by counted lines with a distinct hatched swatch for unknown line counts.`;

  return `<svg class="figure-svg" viewBox="0 0 ${svgW} ${totalH}" role="img" aria-labelledby="orrery-map-title orrery-map-desc" xmlns="http://www.w3.org/2000/svg">
        <title id="orrery-map-title">${escapeHtml(titleText)}</title>
        <desc id="orrery-map-desc">${escapeHtml(descText)}</desc>
        <defs>
          <pattern id="orrery-unknown-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" fill="#fef3c7"/>
            <line x1="0" y1="0" x2="0" y2="8" stroke="#92400e" stroke-width="1.5" stroke-opacity="0.22"/>
          </pattern>
        </defs>
        ${groupMarkup.join('\n        ')}
      </svg>`;
}

function formatLineRange(low: number, high: number): string {
  return low === high ? String(low) : `${low}–${high}`;
}

function renderLegendHtml(maxLines: number): string {
  let rangeLabels: readonly string[];
  if (maxLines <= 0) {
    rangeLabels = ['0 lines', '1–25%', '26–50%', '51–75%', '76–100%'];
  } else if (maxLines < 4) {
    rangeLabels = ['0 lines', '≤25% of max', '26–50% of max', '51–75% of max', `>75% (max ${maxLines})`];
  } else {
    const q3 = Math.min(maxLines - 1, Math.max(3, Math.floor(maxLines * 0.75)));
    const q2 = Math.min(q3 - 1, Math.max(2, Math.floor(maxLines * 0.5)));
    const q1 = Math.min(q2 - 1, Math.max(1, Math.floor(maxLines * 0.25)));
    rangeLabels = [
      '0 lines',
      formatLineRange(1, q1),
      formatLineRange(q1 + 1, q2),
      formatLineRange(q2 + 1, q3),
      formatLineRange(q3 + 1, maxLines),
    ];
  }

  const swatches = LINE_SHADE_RAMP.map(
    (style, idx) =>
      `<span class="orrery-legend-item"><span class="orrery-swatch" style="background:${style.fill};border-color:${style.stroke}" aria-hidden="true"></span>${escapeHtml(rangeLabels[idx]!)}</span>`,
  ).join('\n          ');

  return `<div class="orrery-legend" role="region" aria-label="Counted-lines map legend">
          <span class="orrery-legend-title">Measure (counted lines):</span>
          ${swatches}
          <span class="orrery-legend-item"><span class="orrery-swatch orrery-swatch-unknown" aria-hidden="true"></span>unknown lines (distinct from 0)</span>
        </div>`;
}

function renderPartsMapTable(params: {
  readonly sortedParts: readonly SurfaceEntity[];
  readonly groupLabelByPart: ReadonlyMap<string, string>;
  readonly realizesByPart: ReadonlyMap<string, readonly SurfaceLink[]>;
  readonly dependsOnByPart: ReadonlyMap<string, readonly SurfaceLink[]>;
  readonly goalsObserved: boolean;
  readonly sharedOnlyGoals: readonly GoalMapEntry[];
  readonly unrealizedGoals: readonly GoalMapEntry[];
}): string {
  const {
    sortedParts,
    groupLabelByPart,
    realizesByPart,
    dependsOnByPart,
    goalsObserved,
    sharedOnlyGoals,
    unrealizedGoals,
  } = params;

  const rowsHtml =
    sortedParts.length > 0
      ? sortedParts
          .map((part) => {
            const kind = factString(part, 'kind', 'unknown');
            const groupLabel = groupLabelByPart.get(part.id) ?? 'No goal recorded';
            const files = factInteger(part, 'files');
            const lines = factInteger(part, 'lines');
            const tests = factTests(part);
            const lastChanged = factString(part, 'lastChanged', 'unknown');
            const realizedCount = goalsObserved
              ? String((realizesByPart.get(part.id) ?? []).length)
              : '<span class="label unknown">unknown</span>';
            const depsCount = (dependsOnByPart.get(part.id) ?? []).length;

            return `<tr>
              <td><a href="#${escapeHtml(part.id)}">${escapeHtml(part.title)}</a> <span class="entity-id">${escapeHtml(part.id)}</span></td>
              <td>${escapeHtml(kind)}</td>
              <td>${escapeHtml(groupLabel)}</td>
              <td>${renderIntOrUnknown(files)}</td>
              <td>${renderIntOrUnknown(lines)}</td>
              <td>${renderTestsCell(tests, false)}</td>
              <td>${renderStringOrUnknown(lastChanged)}</td>
              <td>${realizedCount}</td>
              <td>${depsCount}</td>
            </tr>`;
          })
          .join('\n            ')
      : '<tr><td colspan="9" class="muted">No parts were recorded in data/orrery.json.</td></tr>';

  const notes: string[] = [];
  if (sharedOnlyGoals.length > 0) {
    const links = sharedOnlyGoals
      .map((g) => `<a href="${escapeHtml(g.goalHref)}">${escapeHtml(g.label)}</a>`)
      .join(', ');
    notes.push(
      `<p class="muted"><strong>Shared-only active goals (${sharedOnlyGoals.length}):</strong> realized only by parts in the Shared group — ${links}.</p>`,
    );
  }
  if (unrealizedGoals.length > 0) {
    const links = unrealizedGoals
      .map((g) => `<a href="${escapeHtml(g.goalHref)}">${escapeHtml(g.label)}</a>`)
      .join(', ');
    notes.push(
      `<p class="muted"><strong>Active goals with no recorded part (${unrealizedGoals.length}):</strong> ${links}.</p>`,
    );
  }

  const tableHtml = `<table data-orrery-table="parts-map">
          <thead>
            <tr>
              <th scope="col">Part</th>
              <th scope="col">Kind</th>
              <th scope="col">Map group</th>
              <th scope="col">Files</th>
              <th scope="col">Lines</th>
              <th scope="col">Tests</th>
              <th scope="col">Last changed</th>
              <th scope="col">Realized goals</th>
              <th scope="col">Dependencies</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>`;

  return `${renderTableWrap(tableHtml, 'Orrery parts map')}${notes.length > 0 ? `\n      ${notes.join('\n      ')}` : ''}`;
}

function renderPartArticle(params: {
  readonly part: SurfaceEntity;
  readonly sourceLocators: ReadonlyMap<string, string>;
  readonly partTitles: ReadonlyMap<string, string>;
  readonly goalTitles: ReadonlyMap<string, string>;
  readonly workTitles: ReadonlyMap<string, string>;
  readonly dependsOnLinks: readonly SurfaceLink[];
  readonly dependedOnByLinks: readonly SurfaceLink[];
  readonly realizesLinks: readonly SurfaceLink[];
  readonly touchedByLinks: readonly SurfaceLink[];
  readonly polarisObserved: boolean;
  readonly polarisUnavailableReason: string | null;
  readonly trajectoryObserved: boolean;
  readonly trajectoryUnavailableReason: string | null;
}): string {
  const { part } = params;
  const label = normalizeLabel(part.label);
  const kind = factString(part, 'kind', 'unknown');
  const role = factString(part, 'role', 'unknown');
  const files = factInteger(part, 'files');
  const lines = factInteger(part, 'lines');
  const tests = factTests(part);
  const lastChanged = factString(part, 'lastChanged', 'unknown');

  const sourceList = (part.sources ?? []).length > 0
    ? (part.sources ?? [])
        .map((ref) => `<code>${escapeHtml(formatSourceRefDisplay(ref, params.sourceLocators))}</code>`)
        .join(', ')
    : '<span class="label unknown">unknown</span> (no source ref recorded)';

  let dependsOnHtml: string;
  if (params.dependsOnLinks.length > 0) {
    const items = params.dependsOnLinks.map((link) =>
      renderLinkListItem({
        from: link.from,
        relation: link.relation,
        to: link.to,
        href: `#${link.to}`,
        title: params.partTitles.get(link.to) ?? link.to,
        targetId: link.to,
        label: link.label,
        why: link.why ?? (link.label === 'unknown' ? link.reason : undefined),
      }),
    );
    dependsOnHtml = renderFoldableLinkList(items, 'dependencies', ORRERY_LINK_FOLD_THRESHOLD);
  } else {
    dependsOnHtml = '<p class="muted">No dependencies recorded.</p>';
  }

  let dependedOnByHtml: string;
  if (params.dependedOnByLinks.length > 0) {
    const items = params.dependedOnByLinks.map((link) =>
      renderLinkListItem({
        from: link.from,
        relation: link.relation,
        to: link.to,
        href: `#${link.from}`,
        title: params.partTitles.get(link.from) ?? link.from,
        targetId: link.from,
        label: link.label,
        why: link.why ?? (link.label === 'unknown' ? link.reason : undefined),
      }),
    );
    dependedOnByHtml = renderFoldableLinkList(items, 'dependent parts', ORRERY_LINK_FOLD_THRESHOLD);
  } else {
    dependedOnByHtml = '<p class="muted">No other recorded part depends on this part.</p>';
  }

  let realizesHtml: string;
  if (params.realizesLinks.length > 0) {
    const items = params.realizesLinks.map((link) =>
      renderLinkListItem({
        from: link.from,
        relation: link.relation,
        to: link.to,
        href: `../polaris/index.html#${link.to}`,
        title: params.goalTitles.get(link.to) ?? link.to,
        targetId: link.to,
        label: link.label,
        why: link.why ?? (link.label === 'unknown' ? link.reason : undefined),
      }),
    );
    const listHtml = renderFoldableLinkList(items, 'realized goals', ORRERY_LINK_FOLD_THRESHOLD);
    const reason = params.polarisUnavailableReason ?? 'Polaris evidence is incomplete.';
    realizesHtml = params.polarisObserved
      ? listHtml
      : `${listHtml}\n          <p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(reason)} Goal links for this part may be incomplete.</p>`;
  } else if (!params.polarisObserved) {
    const reason = params.polarisUnavailableReason ?? 'Polaris had no read or partial sources.';
    realizesHtml = `<p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(reason)}</p>`;
  } else {
    realizesHtml = '<p class="muted">No goal recorded.</p>';
  }

  let touchedByHtml: string;
  if (params.touchedByLinks.length > 0) {
    const items = params.touchedByLinks.map((link) =>
      renderLinkListItem({
        from: link.from,
        relation: link.relation,
        to: link.to,
        href: `../trajectory/index.html#${link.from}`,
        title: params.workTitles.get(link.from) ?? link.from,
        targetId: link.from,
        label: link.label,
        why: link.why,
      }),
    );
    const listHtml = renderFoldableLinkList(items, 'touching work items', ORRERY_LINK_FOLD_THRESHOLD);
    const reason = params.trajectoryUnavailableReason ?? 'Trajectory evidence is incomplete.';
    touchedByHtml = params.trajectoryObserved
      ? listHtml
      : `${listHtml}\n          <p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(reason)} Work touching this part may be incomplete.</p>`;
  } else if (!params.trajectoryObserved) {
    const reason = params.trajectoryUnavailableReason ?? 'Trajectory had no read or partial sources.';
    touchedByHtml = `<p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(reason)}</p>`;
  } else {
    touchedByHtml = '<p class="muted">No work recorded.</p>';
  }

  const unknownNote =
    label === 'unknown' && part.reason
      ? `<p class="muted">${escapeHtml(part.reason)}</p>`
      : '';

  return `<article class="entity orrery-part-card" id="${escapeHtml(part.id)}" data-kind="${escapeHtml(kind)}">
        <div class="orrery-part-head">
          <h3>${escapeHtml(part.title)}</h3>
          <span class="entity-id">${escapeHtml(part.id)}</span>
          <span class="label ${label}">${label}</span>
          <span class="badge">kind: ${escapeHtml(kind)}</span>
        </div>
        ${unknownNote}
        <p class="orrery-part-summary"><strong>Role:</strong> ${renderStringOrUnknown(role)} <span class="orrery-part-sources muted">· <strong>Sources:</strong> ${sourceList}</span></p>
        <ul class="orrery-facts-strip" aria-label="Part facts">
          <li class="orrery-fact-pill"><span class="orrery-fact-key">Files</span> <span>${renderIntOrUnknown(files)}</span></li>
          <li class="orrery-fact-pill"><span class="orrery-fact-key">Lines</span> <span>${renderIntOrUnknown(lines)}</span></li>
          <li class="orrery-fact-pill"><span class="orrery-fact-key">Tests</span> <span>${renderTestsCell(tests, true)}</span></li>
          <li class="orrery-fact-pill"><span class="orrery-fact-key">Last changed</span> <span>${renderStringOrUnknown(lastChanged)}</span></li>
        </ul>
        <div class="orrery-links-grid">
          <div class="orrery-links-cell">
            <h4>Depends on</h4>
            ${dependsOnHtml}
          </div>
          <div class="orrery-links-cell">
            <h4>Depended on by</h4>
            ${dependedOnByHtml}
          </div>
          <div class="orrery-links-cell">
            <h4>Realizes</h4>
            ${realizesHtml}
          </div>
          <div class="orrery-links-cell">
            <h4>Touched by</h4>
            ${touchedByHtml}
          </div>
        </div>
      </article>`;
}

/** Render `<out>/orrery/index.html` from `data/orrery.json` and optional sibling surface records. */
export function renderOrreryPage(outDir: string): OrreryPageResult | OrreryPageError {
  const loadedCapture = loadValidatedSiteCapture(outDir, undefined, { requireWritable: true });
  if (!loadedCapture.ok) return { ok: false, exitCode: loadedCapture.exitCode, error: loadedCapture.error };
  const { outReal } = loadedCapture;
  const rawCapture = loadedCapture.capture;
  const capture = screenCaptureMetadata(rawCapture).capture;

  const loadedOrrery = readTypedSurfaceRecord(outReal, 'orrery', rawCapture);
  if (loadedOrrery.status !== 'ok') {
    return { ok: false, exitCode: 2, error: loadedOrrery.reason };
  }
  const orrery = screenSurfaceRecord(loadedOrrery.record).record;

  const goalsState = readSiblingSurface(outReal, 'polaris', rawCapture);
  const trajectoryState = readSiblingSurface(outReal, 'trajectory', rawCapture);
  const goalsSurface = goalsState.record;
  const trajectorySurface = trajectoryState.record;
  const goalsObserved = goalsState.observed;
  const trajectoryObserved = trajectoryState.observed;

  const sortedParts = [...orrery.entities].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const partIds = new Set(sortedParts.map((p) => p.id));
  const partTitles = new Map(sortedParts.map((p) => [p.id, p.title]));
  const goalIds = new Set((goalsSurface?.entities ?? []).map((g) => g.id));
  const goalTitles = new Map((goalsSurface?.entities ?? []).map((g) => [g.id, g.title]));
  const workTitles = new Map((trajectorySurface?.entities ?? []).map((w) => [w.id, w.title]));
  const sourceLocators = new Map(orrery.sources.map((s) => [s.id, s.locator]));

  const activeGoalIds = new Set((goalsSurface?.entities ?? []).filter(isActiveGoal).map((g) => g.id));

  const dependsOnByPart = new Map<string, SurfaceLink[]>();
  const dependedOnByPart = new Map<string, SurfaceLink[]>();
  const realizesByPart = new Map<string, SurfaceLink[]>();
  const realizedActiveGoalsByPart = new Map<string, string[]>();

  for (const link of orrery.links) {
    if (link.relation === 'depends-on' && partIds.has(link.from) && partIds.has(link.to)) {
      const outList = dependsOnByPart.get(link.from) ?? [];
      outList.push(link);
      dependsOnByPart.set(link.from, outList);

      const inList = dependedOnByPart.get(link.to) ?? [];
      inList.push(link);
      dependedOnByPart.set(link.to, inList);
    } else if (link.relation === 'realizes' && partIds.has(link.from) && (goalsObserved || goalIds.has(link.to))) {
      const list = realizesByPart.get(link.from) ?? [];
      list.push(link);
      realizesByPart.set(link.from, list);

      if (activeGoalIds.has(link.to)) {
        const goalList = realizedActiveGoalsByPart.get(link.from) ?? [];
        if (!goalList.includes(link.to)) {
          goalList.push(link.to);
          goalList.sort();
          realizedActiveGoalsByPart.set(link.from, goalList);
        }
      }
    }
  }

  const touchedByPart = new Map<string, SurfaceLink[]>();
  let incomingTouches = 0;
  if (trajectorySurface !== null) {
    const workIds = new Set(trajectorySurface.entities.map((w) => w.id));
    for (const link of trajectorySurface.links) {
      if (link.relation !== 'touches') continue;
      if (!workIds.has(link.from) || !partIds.has(link.to)) continue;
      const list = touchedByPart.get(link.to) ?? [];
      list.push(link);
      touchedByPart.set(link.to, list);
      incomingTouches += 1;
    }
  }

  let maxLines = 0;
  for (const part of sortedParts) {
    const lines = factInteger(part, 'lines');
    if (typeof lines === 'number' && lines > maxLines) {
      maxLines = lines;
    }
  }

  const { groups, sharedOnlyGoals, unrealizedGoals, groupLabelByPart } = buildDeterministicMapGroups({
    sortedParts,
    goalsSurface,
    goalsObserved,
    realizedActiveGoalsByPart,
  });

  const companions = detectSiteCompanions(outReal);
  const companionBannerHtml =
    companions.orreryCity !== null
      ? `\n    ${renderInteractiveCompanionBanner(companions.orreryCity)}`
      : '';

  const orreryObserved = hasReadSource(orrery);
  const headlineLabel = normalizeLabel(orrery.headline.label);
  const headlineReasonHtml =
    headlineLabel === 'unknown' && orrery.headline.reason
      ? `<p class="muted">${escapeHtml(orrery.headline.reason)}</p>`
      : '';

  const polarisUnavailableReason = formatSiblingUnavailableReason('Polaris', goalsState);
  const trajectoryUnavailableReason = formatSiblingUnavailableReason('Trajectory', trajectoryState);

  const goalMappingDisclosure = !goalsObserved
    ? `<p class="muted"><span class="label unknown">unknown</span> — ${escapeHtml(polarisUnavailableReason ?? 'Polaris goal data is unavailable.')} Goal grouping is unknown.</p>`
    : '';

  const mapSvgHtml = renderSpatialMapSvg({
    projectName: capture.project.name,
    groups,
    sharedOnlyGoals,
    unrealizedGoals,
    maxLines,
  });
  const legendHtml = renderLegendHtml(maxLines);
  const mapTableHtml = renderPartsMapTable({
    sortedParts,
    groupLabelByPart,
    realizesByPart,
    dependsOnByPart,
    goalsObserved,
    sharedOnlyGoals,
    unrealizedGoals,
  });

  const partsHtml =
    sortedParts.length > 0
      ? sortedParts
          .map((part) =>
            renderPartArticle({
              part,
              sourceLocators,
              partTitles,
              goalTitles,
              workTitles,
              dependsOnLinks: dependsOnByPart.get(part.id) ?? [],
              dependedOnByLinks: dependedOnByPart.get(part.id) ?? [],
              realizesLinks: realizesByPart.get(part.id) ?? [],
              touchedByLinks: touchedByPart.get(part.id) ?? [],
              polarisObserved: goalsObserved,
              polarisUnavailableReason,
              trajectoryObserved,
              trajectoryUnavailableReason,
            }),
          )
          .join('\n      ')
      : orreryObserved
        ? '<p class="muted">No parts were recorded.</p>'
        : '<p class="muted"><span class="label unknown">unknown</span> — No Orrery sources were read.</p>';

  const partsHeadingCount = orreryObserved ? String(sortedParts.length) : '<span class="label unknown">unknown</span>';

  const bodyHtml = `    <section class="headline-panel" data-orrery-section="headline" aria-labelledby="orrery-heading">
      <h1 id="orrery-heading">${escapeHtml(capture.project.name)} — Orrery</h1>
      <p class="headline-question">What exists today, where does it live, and in what state?</p>
      <p class="headline-answer" data-headline>${escapeHtml(orrery.headline.text)} <span class="label ${headlineLabel}">${headlineLabel}</span></p>
      ${headlineReasonHtml}
    </section>${companionBannerHtml}

    <section data-orrery-section="map" aria-labelledby="map-heading">
      <h2 id="map-heading">Spatial map</h2>
      ${goalMappingDisclosure}
      <figure>
        ${renderFigureWrap(mapSvgHtml, 'Orrery spatial map diagram')}
        ${legendHtml}
        <figcaption>Groups and parts are strictly ordered by id so places stay put across runs. Active goals realized only by shared parts appear inside Shared; active goals with no recorded part appear in the dashed band below. Click any part tile to jump to its ledger entry. Tile shade encodes counted lines only; presence is not health or verification. The table below carries the same facts.</figcaption>
      </figure>
      ${mapTableHtml}
    </section>

    <section data-orrery-section="parts" aria-labelledby="parts-heading">
      <h2 id="parts-heading">Parts (${partsHeadingCount})</h2>
      ${partsHtml}
    </section>

    <section data-orrery-section="disagreements" aria-labelledby="disagreements-heading">
      <h2 id="disagreements-heading">Disagreements</h2>
      ${renderDisagreementsSection(orrery)}
    </section>

    <section data-orrery-section="unknowns" aria-labelledby="unknowns-heading">
      <h2 id="unknowns-heading">What this page does not know</h2>
      ${renderUnknownsSection(orrery)}
    </section>

    <section data-orrery-section="sources" aria-labelledby="sources-heading">
      <h2 id="sources-heading">Source coverage</h2>
      ${renderSourcesSection(orrery, 'data-orrery-table="sources"')}
    </section>`;

  const html = renderPageShell({
    capture,
    page: 'orrery',
    title: `${capture.project.name} — Orrery`,
    assetPrefix: '..',
    bodyHtml,
    extraHeadHtml: ORRERY_PAGE_STYLE,
    companions,
  });

  const pagePath = path.join(outReal, 'orrery', 'index.html');
  writeSiteFileAtomic(outReal, 'orrery/index.html', html);

  return {
    ok: true,
    outDir: outReal,
    pagePath,
    partsRendered: sortedParts.length,
    mapGroupsRendered: groups.length + (unrealizedGoals.length > 0 ? 1 : 0),
    incomingTouches,
    cityLinked: companions.orreryCity !== null,
  };
}
