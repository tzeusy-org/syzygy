// `syzygy site orrery page`: renders `<out>/orrery/index.html` from `data/orrery.json`
// plus optional `data/polaris.json` and `data/trajectory.json` siblings.
// Deterministic spatial SVG map grouped by active goal / Shared / No goal recorded,
// neutral monochromatic counted-line shading + distinct Unknown look (zero red/amber/green
// health colors on part tiles), paired text-equivalent table, zero network loads.
import * as path from 'node:path';
import { resolvePathIntent } from '../path-intent.js';
import {
  hasReadSource,
  isActiveGoal,
  readBoundedJsonFile,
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

export interface OrreryPageResult {
  readonly ok: true;
  readonly outDir: string;
  readonly pagePath: string;
  readonly partsRendered: number;
  readonly mapGroupsRendered: number;
  readonly incomingTouches: number;
}

interface OrreryPageError {
  readonly ok: false;
  readonly error: string;
}

interface MapGroup {
  readonly id: string;
  readonly label: string;
  readonly kind: 'goal' | 'shared' | 'unlinked' | 'unknown';
  readonly goalHref?: string;
  readonly emptyNote?: string;
  readonly parts: readonly SurfaceEntity[];
}

interface ShadeStyle {
  readonly fill: string;
  readonly stroke: string;
  readonly text: string;
  readonly subtext: string;
  readonly isUnknown: boolean;
}

const FOLD_THRESHOLD = 10;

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
.orrery-map-wrap {
  overflow-x: auto;
  max-width: 100%;
}
.orrery-map-svg {
  display: block;
  width: 100%;
  height: auto;
  max-width: 66rem;
  margin: 0 auto;
}
.orrery-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem 1rem;
  margin: 0.75rem 0 0.25rem;
  padding: 0.55rem 0.75rem;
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
.part-kind-badge {
  display: inline-block;
  font-size: 0.76rem;
  font-weight: 600;
  padding: 0.1rem 0.45rem;
  border-radius: 3px;
  border: 1px solid var(--border-strong);
  background: var(--bg-subtle);
  color: var(--text-primary);
}
.entity-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.65rem;
  margin-bottom: 0.5rem;
}
.part-facts-dl {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
  gap: 0.45rem 1rem;
  margin: 0.5rem 0 0.75rem;
  padding: 0.6rem 0.75rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  font-size: 0.88rem;
}
.part-facts-dl div {
  margin: 0;
}
.part-facts-dl dt {
  font-weight: 700;
  color: var(--text-secondary);
  font-size: 0.8rem;
}
.part-facts-dl dd {
  margin: 0.1rem 0 0;
}
.part-links-group {
  margin-top: 0.6rem;
  padding-top: 0.45rem;
  border-top: 1px solid var(--border-color);
}
.part-links-group h4 {
  font-size: 0.9rem;
  margin: 0 0 0.25rem;
  color: var(--text-secondary);
}
</style>`;

function normalizeLabel(label: string): EpistemicLabel {
  if (label === 'observed' || label === 'inferred' || label === 'unknown') return label;
  return 'unknown';
}

function readOptionalSurface(
  outReal: string,
  surface: 'polaris' | 'trajectory',
  expectedRevision: string | null,
): SurfaceRecord | null {
  const raw = readBoundedJsonFile(path.join(outReal, 'data', `${surface}.json`));
  if (!raw.ok) return null;
  const validated = validateSurfaceRecord(raw.data, surface);
  if (!validated.ok) return null;
  if (validated.value.revision !== expectedRevision) return null;
  return validated.value;
}

function factString(entity: SurfaceEntity, key: string): string {
  const val = unwrapFact(entity.facts[key]);
  if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  return 'unknown';
}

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
      }
    } else if (goals.length >= 2) {
      sharedParts.push(part);
      groupLabelByPart.set(part.id, 'Shared');
    } else {
      unlinkedParts.push(part);
      groupLabelByPart.set(part.id, 'No goal recorded');
    }
  }

  const groups: MapGroup[] = [];
  for (const goal of activeGoals) {
    const exclusive = exclusiveByGoal.get(goal.id) ?? [];
    const totalRealizing = totalByGoal.get(goal.id) ?? 0;
    const label = `${goal.title} (${goal.id})`;
    for (const part of exclusive) {
      groupLabelByPart.set(part.id, label);
    }
    groups.push({
      id: `group:${goal.id}`,
      label,
      kind: 'goal',
      goalHref: `../polaris/index.html#${goal.id}`,
      emptyNote:
        totalRealizing === 0
          ? 'No part recorded realizing this goal'
          : 'Realized only by shared part(s) (see Shared group)',
      parts: exclusive,
    });
  }

  if (sharedParts.length > 0) {
    groups.push({
      id: 'group:shared',
      label: 'Shared',
      kind: 'shared',
      parts: sharedParts,
    });
  }

  if (unlinkedParts.length > 0 || groups.length === 0) {
    groups.push({
      id: 'group:no-goal',
      label: 'No goal recorded',
      kind: 'unlinked',
      emptyNote: 'No parts recorded.',
      parts: unlinkedParts,
    });
  }

  return { groups, groupLabelByPart };
}

function renderSpatialMapSvg(params: {
  readonly projectName: string;
  readonly groups: readonly MapGroup[];
  readonly maxLines: number;
}): string {
  const { projectName, groups, maxLines } = params;
  const svgW = 920;
  const outerPadX = 20;
  const outerPadY = 20;
  const groupPadX = 14;
  const groupHeaderH = 30;
  const groupPadBottom = 14;
  const groupGapY = 16;
  const tileCols = 3;
  const tileW = 272;
  const tileH = 66;
  const tileGapX = 18;
  const tileGapY = 14;
  const emptyBoxH = 40;

  let cursorY = outerPadY;
  const groupMarkup: string[] = [];

  for (const group of groups) {
    const groupW = svgW - outerPadX * 2;
    const rows = group.parts.length === 0 ? 0 : Math.ceil(group.parts.length / tileCols);
    const bodyH =
      rows === 0 ? emptyBoxH : rows * tileH + Math.max(0, rows - 1) * tileGapY;
    const groupH = groupHeaderH + bodyH + groupPadBottom;

    const borderStroke =
      group.kind === 'unknown' ? '#92400e' : group.kind === 'unlinked' ? '#64748b' : '#475569';
    const borderDash =
      group.kind === 'unknown' || group.parts.length === 0 ? ' stroke-dasharray="6 4"' : '';
    const groupBg = group.kind === 'unknown' ? '#fffbeb' : '#ffffff';

    const innerParts: string[] = [];
    if (group.parts.length === 0) {
      const noteText = group.emptyNote ?? 'No part recorded realizing this goal';
      innerParts.push(
        `<rect x="${outerPadX + groupPadX}" y="${cursorY + groupHeaderH}" width="${groupW - groupPadX * 2}" height="${emptyBoxH}" rx="5" fill="#f8fafc" stroke="#94a3b8" stroke-dasharray="4 3"/>` +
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
        const kind = factString(part, 'kind');
        const shade = shadeForLines(lines, maxLines);

        const filesLabel = files === 'unknown' ? 'unknown files' : `${files} ${files === 1 ? 'file' : 'files'}`;
        const linesLabel = lines === 'unknown' ? 'unknown lines' : `${lines} ${lines === 1 ? 'line' : 'lines'}`;
        const dashAttr = shade.isUnknown ? ' stroke-dasharray="4 3"' : '';

        // NEVER emit id="part:..." inside <svg> (Check 4 requires each entity ID exactly once on its owning element).
        innerParts.push(
          `<g data-part-id="${escapeHtml(part.id)}" data-lines="${lines === 'unknown' ? 'unknown' : String(lines)}">` +
            `<rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="5" fill="${shade.fill}" stroke="${shade.stroke}" stroke-width="1.5"${dashAttr}/>` +
            `<text x="${x + 10}" y="${y + 20}" font-size="11.5" font-weight="700" font-family="ui-monospace, SFMono-Regular, monospace" fill="${shade.text}">${escapeHtml(truncateSvgText(part.id, 34))}</text>` +
            `<text x="${x + 10}" y="${y + 39}" font-size="11.5" font-family="ui-sans-serif, system-ui, sans-serif" fill="${shade.text}">${escapeHtml(truncateSvgText(`${kind} · ${filesLabel}`, 36))}</text>` +
            `<text x="${x + 10}" y="${y + 56}" font-size="11" font-weight="600" font-family="ui-sans-serif, system-ui, sans-serif" fill="${shade.subtext}">${escapeHtml(linesLabel)}</text>` +
            `</g>`,
        );
      }
    }

    const headerMeta = `${group.label} — ${group.parts.length} ${group.parts.length === 1 ? 'part' : 'parts'}`;
    groupMarkup.push(
      `<g data-group-id="${escapeHtml(group.id)}" data-group-kind="${escapeHtml(group.kind)}">` +
        `<rect x="${outerPadX}" y="${cursorY}" width="${groupW}" height="${groupH}" rx="8" fill="${groupBg}" stroke="${borderStroke}" stroke-width="1.5"${borderDash}/>` +
        `<text x="${outerPadX + groupPadX}" y="${cursorY + 20}" font-size="12.5" font-weight="700" font-family="ui-sans-serif, system-ui, sans-serif" fill="#14191f">${escapeHtml(truncateSvgText(headerMeta, 96))}</text>` +
        `${innerParts.join('')}` +
        `</g>`,
    );

    cursorY += groupH + groupGapY;
  }

  const totalH = Math.max(120, cursorY + 4);
  const totalParts = groups.reduce((sum, g) => sum + g.parts.length, 0);
  const titleText = `${projectName} Orrery spatial map`;
  const descText = `${totalParts} part(s) across ${groups.length} deterministic group(s), shaded solely by counted lines with a distinct hatched swatch for unknown line counts.`;

  return `<svg class="orrery-map-svg" viewBox="0 0 ${svgW} ${totalH}" role="img" aria-labelledby="orrery-map-title orrery-map-desc" xmlns="http://www.w3.org/2000/svg">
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
  readonly emptyGoalGroups: readonly MapGroup[];
}): string {
  const { sortedParts, groupLabelByPart, realizesByPart, dependsOnByPart, goalsObserved, emptyGoalGroups } = params;

  const rowsHtml =
    sortedParts.length > 0
      ? sortedParts
          .map((part) => {
            const kind = factString(part, 'kind');
            const groupLabel = groupLabelByPart.get(part.id) ?? 'No goal recorded';
            const files = factInteger(part, 'files');
            const lines = factInteger(part, 'lines');
            const tests = factTests(part);
            const lastChanged = factString(part, 'lastChanged');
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

  const emptyGoalsNote =
    emptyGoalGroups.length > 0
      ? `<p class="muted"><strong>Active goals with empty map groups:</strong> ${emptyGoalGroups
          .map((g) =>
            g.goalHref !== undefined
              ? `<a href="${escapeHtml(g.goalHref)}">${escapeHtml(g.label)}</a> (${escapeHtml(g.emptyNote ?? 'No part recorded realizing this goal')})`
              : escapeHtml(g.label),
          )
          .join('; ')}.</p>`
      : '';

  return `<div class="table-wrap">
        <table data-orrery-table="parts-map">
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
        </table>
      </div>
      ${emptyGoalsNote}`;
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
  readonly hasPolaris: boolean;
  readonly polarisObserved: boolean;
  readonly hasTrajectory: boolean;
  readonly trajectoryObserved: boolean;
}): string {
  const { part } = params;
  const label = normalizeLabel(part.label);
  const kind = factString(part, 'kind');
  const role = factString(part, 'role');
  const files = factInteger(part, 'files');
  const lines = factInteger(part, 'lines');
  const tests = factTests(part);
  const lastChanged = factString(part, 'lastChanged');

  const sourceList = (part.sources ?? []).length > 0
    ? (part.sources ?? [])
        .map((ref) => `<code>${escapeHtml(formatSourceRefDisplay(ref, params.sourceLocators))}</code>`)
        .join(', ')
    : '<span class="label unknown">unknown</span> (no source ref recorded)';

  let dependsOnHtml: string;
  if (params.dependsOnLinks.length > 0) {
    const items = params.dependsOnLinks.map((link) => {
      const linkLabel = normalizeLabel(link.label);
      const targetTitle = params.partTitles.get(link.to) ?? link.to;
      const why = link.why ? ` — ${escapeHtml(link.why)}` : '';
      return `<li data-link="${escapeHtml(link.from)} ${escapeHtml(link.relation)} ${escapeHtml(link.to)}"><a href="#${escapeHtml(link.to)}">${escapeHtml(targetTitle)}</a> <span class="entity-id">${escapeHtml(link.to)}</span> <span class="label ${linkLabel}">${linkLabel}</span>${why}</li>`;
    });
    dependsOnHtml = renderFoldableLinkList(items, 'dependencies');
  } else {
    dependsOnHtml = '<p class="muted">No dependencies recorded.</p>';
  }

  let dependedOnByHtml: string;
  if (params.dependedOnByLinks.length > 0) {
    const items = params.dependedOnByLinks.map((link) => {
      const linkLabel = normalizeLabel(link.label);
      const sourceTitle = params.partTitles.get(link.from) ?? link.from;
      const why = link.why ? ` — ${escapeHtml(link.why)}` : '';
      return `<li data-link="${escapeHtml(link.from)} ${escapeHtml(link.relation)} ${escapeHtml(link.to)}"><a href="#${escapeHtml(link.from)}">${escapeHtml(sourceTitle)}</a> <span class="entity-id">${escapeHtml(link.from)}</span> <span class="label ${linkLabel}">${linkLabel}</span>${why}</li>`;
    });
    dependedOnByHtml = renderFoldableLinkList(items, 'dependent parts');
  } else {
    dependedOnByHtml = '<p class="muted">No other recorded part depends on this part.</p>';
  }

  let realizesHtml: string;
  if (params.realizesLinks.length > 0) {
    const items = params.realizesLinks.map((link) => {
      const linkLabel = normalizeLabel(link.label);
      const goalTitle = params.goalTitles.get(link.to) ?? link.to;
      const why = link.why ? ` — ${escapeHtml(link.why)}` : '';
      return `<li data-link="${escapeHtml(link.from)} ${escapeHtml(link.relation)} ${escapeHtml(link.to)}"><a href="../polaris/index.html#${escapeHtml(link.to)}">${escapeHtml(goalTitle)}</a> <span class="entity-id">${escapeHtml(link.to)}</span> <span class="label ${linkLabel}">${linkLabel}</span>${why}</li>`;
    });
    realizesHtml = renderFoldableLinkList(items, 'realized goals');
  } else if (!params.hasPolaris) {
    realizesHtml = '<p class="muted"><span class="label unknown">unknown</span> — Polaris data file not yet available.</p>';
  } else if (!params.polarisObserved) {
    realizesHtml = '<p class="muted"><span class="label unknown">unknown</span> — Polaris had no read or partial sources.</p>';
  } else {
    realizesHtml = '<p class="muted">No goal recorded.</p>';
  }

  let touchedByHtml: string;
  if (params.touchedByLinks.length > 0) {
    const items = params.touchedByLinks.map((link) => {
      const linkLabel = normalizeLabel(link.label);
      const workTitle = params.workTitles.get(link.from) ?? link.from;
      const why = link.why ? ` — ${escapeHtml(link.why)}` : '';
      return `<li data-link="${escapeHtml(link.from)} ${escapeHtml(link.relation)} ${escapeHtml(link.to)}"><a href="../trajectory/index.html#${escapeHtml(link.from)}">${escapeHtml(workTitle)}</a> <span class="entity-id">${escapeHtml(link.from)}</span> <span class="label ${linkLabel}">${linkLabel}</span>${why}</li>`;
    });
    touchedByHtml = renderFoldableLinkList(items, 'touching work items');
  } else if (!params.hasTrajectory) {
    touchedByHtml = '<p class="muted"><span class="label unknown">unknown</span> — Trajectory data file not yet available.</p>';
  } else if (!params.trajectoryObserved) {
    touchedByHtml = '<p class="muted"><span class="label unknown">unknown</span> — Trajectory had no read or partial sources.</p>';
  } else {
    touchedByHtml = '<p class="muted">No work recorded.</p>';
  }

  const unknownNote =
    label === 'unknown' && part.reason
      ? `<p class="muted">${escapeHtml(part.reason)}</p>`
      : '';

  return `<article class="entity" id="${escapeHtml(part.id)}" data-kind="${escapeHtml(kind)}">
        <div class="entity-header">
          <h3>${escapeHtml(part.title)}</h3>
          <span class="entity-id">${escapeHtml(part.id)}</span>
        </div>
        <div class="entity-meta-row">
          <span class="label ${label}">${label}</span>
          <span class="part-kind-badge">kind: ${escapeHtml(kind)}</span>
        </div>
        ${unknownNote}
        <p><strong>Role:</strong> ${renderStringOrUnknown(role)}</p>
        <dl class="part-facts-dl">
          <div><dt>Files</dt><dd>${renderIntOrUnknown(files)}</dd></div>
          <div><dt>Lines</dt><dd>${renderIntOrUnknown(lines)}</dd></div>
          <div><dt>Tests</dt><dd>${renderTestsCell(tests, true)}</dd></div>
          <div><dt>Last changed</dt><dd>${renderStringOrUnknown(lastChanged)}</dd></div>
        </dl>
        <p class="muted"><strong>Sources:</strong> ${sourceList}</p>
        <div class="part-links-group">
          <h4>Depends on</h4>
          ${dependsOnHtml}
        </div>
        <div class="part-links-group">
          <h4>Depended on by</h4>
          ${dependedOnByHtml}
        </div>
        <div class="part-links-group">
          <h4>Realizes</h4>
          ${realizesHtml}
        </div>
        <div class="part-links-group">
          <h4>Touched by</h4>
          ${touchedByHtml}
        </div>
      </article>`;
}

function renderSourcesSection(orrery: SurfaceRecord): string {
  const cov = orrery.coverage;
  const totalDisplay = cov.total === null ? '<span class="label unknown">unknown</span>' : String(cov.total);
  const leftOutHtml =
    cov.leftOut && cov.leftOut.length > 0
      ? `<ul>${cov.leftOut
          .map((item) => `<li><strong>${escapeHtml(item.what)}:</strong> ${escapeHtml(item.why)}</li>`)
          .join('')}</ul>`
      : '<p class="muted">Nothing explicitly left out.</p>';

  const rows = orrery.sources.map((src) => {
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
        <table data-orrery-table="sources">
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

/** Render `<out>/orrery/index.html` from `data/orrery.json` and optional sibling surface records. */
export function renderOrreryPage(outDir: string): OrreryPageResult | OrreryPageError {
  const outIntent = resolvePathIntent(path.resolve(outDir));
  if (!outIntent.resolved) {
    return {
      ok: false,
      error: `output directory cannot be resolved (${outIntent.reason}): ${outIntent.detail}`,
    };
  }
  const outReal = outIntent.realPath;

  const captureRaw = readBoundedJsonFile(path.join(outReal, 'data', 'capture.json'));
  if (!captureRaw.ok) return captureRaw;
  const captureValidated = validateCaptureRecord(captureRaw.data);
  if (!captureValidated.ok) {
    return { ok: false, error: `capture.json invalid: ${captureValidated.errors.join('; ')}` };
  }
  const capture = captureValidated.value;

  const orreryRaw = readBoundedJsonFile(path.join(outReal, 'data', 'orrery.json'));
  if (!orreryRaw.ok) return orreryRaw;
  const orreryValidated = validateSurfaceRecord(orreryRaw.data, 'orrery');
  if (!orreryValidated.ok) {
    return { ok: false, error: `orrery.json invalid: ${orreryValidated.errors.join('; ')}` };
  }
  const orrery = orreryValidated.value;
  if (orrery.revision !== capture.revision) {
    return {
      ok: false,
      error: `orrery.json revision ${JSON.stringify(orrery.revision)} does not match capture.revision ${JSON.stringify(capture.revision)}`,
    };
  }

  const goalsSurface = readOptionalSurface(outReal, 'polaris', capture.revision);
  const trajectorySurface = readOptionalSurface(outReal, 'trajectory', capture.revision);
  const goalsObserved = hasReadSource(goalsSurface);
  const trajectoryObserved = hasReadSource(trajectorySurface);

  const sortedParts = [...orrery.entities].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const partIds = new Set(sortedParts.map((p) => p.id));
  const partTitles = new Map(sortedParts.map((p) => [p.id, p.title]));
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
    } else if (link.relation === 'realizes' && partIds.has(link.from)) {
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

  const { groups, groupLabelByPart } = buildDeterministicMapGroups({
    sortedParts,
    goalsSurface,
    goalsObserved,
    realizedActiveGoalsByPart,
  });
  const emptyGoalGroups = groups.filter((g) => g.kind === 'goal' && g.parts.length === 0);

  const headlineLabel = normalizeLabel(orrery.headline.label);
  const headlineReasonHtml =
    headlineLabel === 'unknown' && orrery.headline.reason
      ? `<p class="muted">${escapeHtml(orrery.headline.reason)}</p>`
      : '';

  const goalMappingDisclosure =
    goalsSurface === null
      ? '<p class="muted"><span class="label unknown">unknown</span> — Polaris goal data is not yet available, so goal grouping is unknown.</p>'
      : !goalsObserved
        ? '<p class="muted"><span class="label unknown">unknown</span> — Polaris had no read or partial sources, so goal grouping is unknown.</p>'
        : '';

  const mapSvgHtml = renderSpatialMapSvg({
    projectName: capture.project.name,
    groups,
    maxLines,
  });
  const legendHtml = renderLegendHtml(maxLines);
  const mapTableHtml = renderPartsMapTable({
    sortedParts,
    groupLabelByPart,
    realizesByPart,
    dependsOnByPart,
    goalsObserved,
    emptyGoalGroups,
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
              hasPolaris: goalsSurface !== null,
              polarisObserved: goalsObserved,
              hasTrajectory: trajectorySurface !== null,
              trajectoryObserved,
            }),
          )
          .join('\n      ')
      : '<p class="muted">No parts were recorded.</p>';

  const disagreementsHtml =
    orrery.disagreements.length > 0
      ? `<ul>${orrery.disagreements
          .map(
            (d) =>
              `<li>${escapeHtml(d.text)} <span class="muted">(${d.sources.map((s) => `<code>${escapeHtml(s)}</code>`).join(', ')})</span></li>`,
          )
          .join('')}</ul>`
      : '<p class="muted">No disagreements between inspected sources were recorded.</p>';

  const unknownsHtml =
    orrery.unknowns.length > 0
      ? `<ul>${orrery.unknowns
          .map(
            (u) =>
              `<li><strong>${escapeHtml(u.question)}</strong> <span class="label unknown">unknown</span> — ${escapeHtml(u.reason)}</li>`,
          )
          .join('')}</ul>`
      : '<p class="muted">No explicit unknowns recorded.</p>';

  const bodyHtml = `    <section class="headline-panel" data-orrery-section="headline" aria-labelledby="orrery-heading">
      <h1 id="orrery-heading">${escapeHtml(capture.project.name)} — Orrery</h1>
      <p class="headline-question">What exists today, where does it live, and in what state?</p>
      <p class="headline-answer" data-headline>${escapeHtml(orrery.headline.text)} <span class="label ${headlineLabel}">${headlineLabel}</span></p>
      ${headlineReasonHtml}
    </section>

    <section data-orrery-section="map" aria-labelledby="map-heading">
      <h2 id="map-heading">Spatial map</h2>
      ${goalMappingDisclosure}
      <figure>
        <div class="orrery-map-wrap">
          ${mapSvgHtml}
        </div>
        ${legendHtml}
        <figcaption>Groups and parts are strictly ordered by id so places stay put across runs. Tile shade encodes counted lines only; presence is not health or verification. The table below carries the same facts.</figcaption>
      </figure>
      ${mapTableHtml}
    </section>

    <section data-orrery-section="parts" aria-labelledby="parts-heading">
      <h2 id="parts-heading">Parts (${sortedParts.length})</h2>
      ${partsHtml}
    </section>

    <section data-orrery-section="disagreements" aria-labelledby="disagreements-heading">
      <h2 id="disagreements-heading">Disagreements</h2>
      ${disagreementsHtml}
    </section>

    <section data-orrery-section="unknowns" aria-labelledby="unknowns-heading">
      <h2 id="unknowns-heading">What this page does not know</h2>
      ${unknownsHtml}
    </section>

    <section data-orrery-section="sources" aria-labelledby="sources-heading">
      <h2 id="sources-heading">Source coverage</h2>
      ${renderSourcesSection(orrery)}
    </section>`;

  const html = renderPageShell({
    capture,
    page: 'orrery',
    title: `${capture.project.name} — Orrery`,
    assetPrefix: '..',
    bodyHtml,
    extraHeadHtml: ORRERY_PAGE_STYLE,
  });

  const pagePath = path.join(outReal, 'orrery', 'index.html');
  writeFileAtomic(pagePath, html);

  return {
    ok: true,
    outDir: outReal,
    pagePath,
    partsRendered: sortedParts.length,
    mapGroupsRendered: groups.length,
    incomingTouches,
  };
}
