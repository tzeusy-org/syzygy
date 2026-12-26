// `syzygy site polaris page`: renders `<out>/polaris/index.html` from `data/polaris.json`
// (plus optional `orrery.json` and `trajectory.json` incoming links) and verifies the
// five Polaris reader questions against the rendered HTML.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resolvePathIntent } from '../path-intent.js';
import {
  hasReadSource,
  isActiveGoal,
  isWithinPath,
  unwrapFact,
  validateCaptureRecord,
  validateSurfaceRecord,
  writeFileAtomic,
  type CaptureRecord,
  type EpistemicLabel,
  type SurfaceEntity,
  type SurfaceLink,
  type SurfaceRecord,
} from './contract.js';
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
  readonly error: string;
}

const FOLD_THRESHOLD = 10;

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
.polaris-figure-wrap {
  overflow-x: auto;
  max-width: 100%;
}
.polaris-figure-svg {
  display: block;
  width: 100%;
  height: auto;
  max-width: 56rem;
  margin: 0 auto;
}
.badge {
  display: inline-block;
  font-size: 0.76rem;
  font-weight: 600;
  padding: 0.1rem 0.45rem;
  border-radius: 3px;
  border: 1px solid var(--border-strong);
  background: var(--bg-subtle);
  color: var(--text-primary);
}
.badge-limit {
  background: #fdf2f2;
  color: #7f1d1d;
  border-color: #b91c1c;
}
.badge-retired {
  background: #f1f5f9;
  color: #475569;
  border-style: dashed;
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
.goal-quote {
  margin: 0.5rem 0;
  padding: 0.45rem 0.75rem;
  border-left: 3px solid var(--border-strong);
  background: var(--bg-subtle);
  color: var(--text-primary);
  font-style: italic;
}
.entity-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.65rem;
  margin-bottom: 0.5rem;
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
.polaris-retired-section {
  background: #f8fafc;
  border: 1px dashed var(--border-strong);
  border-radius: 6px;
  padding: 1rem;
  margin: 1.5rem 0;
}
.polaris-retired-section > h2 {
  margin-top: 0;
}
.polaris-supplement {
  background: var(--inferred-bg);
  border: 1px solid var(--inferred-border);
  border-left: 4px solid var(--inferred-border);
  border-radius: 6px;
  padding: 0.85rem 1rem;
  margin: 1.25rem 0;
}
.goal-links-group {
  margin-top: 0.65rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--border-color);
}
.goal-links-group h4 {
  font-size: 0.9rem;
  margin: 0 0 0.3rem;
  color: var(--text-secondary);
}
</style>`;

function normalizeLabel(label: string): EpistemicLabel {
  if (label === 'observed' || label === 'inferred' || label === 'unknown') return label;
  return 'unknown';
}

function readJsonFile(filePath: string): { readonly ok: true; readonly data: unknown } | { readonly ok: false; readonly error: string } {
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

function readOptionalSurface(outReal: string, surface: 'orrery' | 'trajectory', expectedRevision: string | null): SurfaceRecord | null {
  const filePath = path.join(outReal, 'data', `${surface}.json`);
  const raw = readJsonFile(filePath);
  if (!raw.ok) return null;
  const validated = validateSurfaceRecord(raw.data, surface);
  if (!validated.ok) return null;
  if (validated.value.revision !== expectedRevision) return null;
  return validated.value;
}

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

function factString(entity: SurfaceEntity, key: string): string | undefined {
  const value = unwrapFact(entity.facts[key]);
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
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

function truncateSvgText(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/gu, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1).trimEnd()}…`;
}

function formatSourceRefDisplay(ref: string, sourceLocators: ReadonlyMap<string, string>): string {
  const hashIdx = ref.indexOf('#');
  const baseId = hashIdx >= 0 ? ref.slice(0, hashIdx) : ref;
  const anchor = hashIdx >= 0 ? ref.slice(hashIdx) : '';
  const locator = sourceLocators.get(baseId);
  if (locator === undefined) return ref;
  return `${locator} (${baseId}${anchor})`;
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

function renderHierarchySvg(
  projectName: string,
  buckets: GoalBuckets,
  parentByGoal: ReadonlyMap<string, string>,
): string {
  const svgWidth = 860;
  const padX = 24;
  const boxW = 256;
  const boxH = 58;
  const gapX = 22;
  const gapY = 18;
  const cols = 3;

  const elements: string[] = [];
  let cursorY = 18;

  // Band 1: Purpose
  const purposeBoxW = 540;
  const purposeBoxH = 58;
  const purposeX = Math.round((svgWidth - purposeBoxW) / 2);
  const primaryPurpose = buckets.purposes[0];
  const purposeCenterX = purposeX + Math.round(purposeBoxW / 2);
  const purposeBottomY = cursorY + purposeBoxH;

  if (primaryPurpose !== undefined) {
    const pTitle = truncateSvgText(primaryPurpose.title, 54);
    const pSub = truncateSvgText(`${goalStandingOf(primaryPurpose)} · ${primaryPurpose.id}`, 64);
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

  cursorY = purposeBottomY + 28;

  // Band 2: Active promises (outcome & capability, non-retired)
  elements.push(
    `<text x="${padX}" y="${cursorY}" font-size="12" font-weight="700" fill="#14191f">Active promises (${buckets.activeGoals.length})</text>`,
  );
  cursorY += 12;

  if (buckets.activeGoals.length === 0) {
    elements.push(
      `<g data-band="active-goals">` +
        `<rect x="${padX}" y="${cursorY}" width="${svgWidth - padX * 2}" height="44" rx="6" fill="#f8fafc" stroke="#94a3b8" stroke-dasharray="4 3"/>` +
        `<text x="${Math.round(svgWidth / 2)}" y="${cursorY + 27}" text-anchor="middle" font-size="12" fill="#475569">No active outcome or capability goals recorded</text>` +
        `</g>`,
    );
    cursorY += 62;
  } else {
    const spineY = purposeBottomY + 12;
    const rows = Math.ceil(buckets.activeGoals.length / cols);
    const activeNodes: string[] = [];
    const edges: string[] = [];

    for (let i = 0; i < buckets.activeGoals.length; i += 1) {
      const goal = buckets.activeGoals[i]!;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = padX + col * (boxW + gapX);
      const y = cursorY + row * (boxH + gapY);
      const cx = x + Math.round(boxW / 2);

      // Connect top-row active goals that link to purpose (or all active goals when purpose exists)
      if (row === 0 && (primaryPurpose !== undefined || parentByGoal.has(goal.id))) {
        edges.push(
          `<path d="M ${purposeCenterX} ${purposeBottomY} L ${purposeCenterX} ${spineY} L ${cx} ${spineY} L ${cx} ${y}" fill="none" stroke="#64748b" stroke-width="1.5"/>`,
        );
      }

      const titleText = truncateSvgText(goal.title, 30);
      const metaText = truncateSvgText(`${goalKindOf(goal)} · ${goalStandingOf(goal)}`, 34);
      const fill = goalKindOf(goal) === 'capability' ? '#ecfdf5' : '#ffffff';
      const stroke = goalKindOf(goal) === 'capability' ? '#1e7a41' : '#0b4f8c';
      activeNodes.push(
        `<g data-node="${escapeHtml(goal.id)}">` +
          `<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>` +
          `<text x="${x + 12}" y="${y + 24}" font-size="12" font-weight="700" fill="#14191f">${escapeHtml(titleText)}</text>` +
          `<text x="${x + 12}" y="${y + 43}" font-size="11" fill="#475569">${escapeHtml(metaText)}</text>` +
          `</g>`,
      );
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
  const separated = [...buckets.limits, ...buckets.retiredGoals, ...buckets.otherGoals];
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
      const tagLabel = isLimit ? 'LIMIT' : isRetired ? 'RETIRED' : 'UNCLASSIFIED';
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

  elements.push(
    `<g data-band="limits-retired">` +
      `<rect x="${padX}" y="${bandTop}" width="${svgWidth - padX * 2}" height="${bandHeight}" rx="8" fill="#fff8f8" stroke="#d6b4b4" stroke-width="1.5"/>` +
      `<text x="${padX + 12}" y="${bandTop + 21}" font-size="12" font-weight="700" fill="#7f1d1d">Limits and retired goals — apart from active promises (${buckets.limits.length} limit, ${buckets.retiredGoals.length} retired)</text>` +
      `${sepNodes.join('')}` +
      `</g>`,
  );

  const totalHeight = bandTop + bandHeight + 18;
  const titleText = `${projectName} Polaris goal hierarchy`;
  const descText = `Purpose (${buckets.purposes.length}), active promises (${buckets.activeGoals.length}), and visually separated limits (${buckets.limits.length}) and retired goals (${buckets.retiredGoals.length}).`;

  return `<svg class="polaris-figure-svg" viewBox="0 0 ${svgWidth} ${totalHeight}" role="img" aria-labelledby="polaris-figure-title polaris-figure-desc" xmlns="http://www.w3.org/2000/svg">
        <title id="polaris-figure-title">${escapeHtml(titleText)}</title>
        <desc id="polaris-figure-desc">${escapeHtml(descText)}</desc>
        ${elements.join('\n        ')}
      </svg>`;
}

function renderHierarchyTable(params: {
  readonly polaris: SurfaceRecord;
  readonly parentByGoal: ReadonlyMap<string, string>;
  readonly realizesByGoal: ReadonlyMap<string, readonly SurfaceLink[]>;
  readonly servesByGoal: ReadonlyMap<string, readonly SurfaceLink[]>;
  readonly orreryObserved: boolean;
  readonly trajectoryObserved: boolean;
}): string {
  if (params.polaris.entities.length === 0) {
    return '<p class="muted">No goals were recorded in <code>data/polaris.json</code>.</p>';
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
    const servesCount = params.trajectoryObserved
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

  return `<div class="table-wrap">
        <table data-polaris-table="goal-hierarchy">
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
        </table>
      </div>`;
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

function renderGoalArticle(params: {
  readonly entity: SurfaceEntity;
  readonly sourceLocators: ReadonlyMap<string, string>;
  readonly parentLinks: readonly SurfaceLink[];
  readonly goalTitles: ReadonlyMap<string, string>;
  readonly realizesLinks: readonly SurfaceLink[];
  readonly servesLinks: readonly SurfaceLink[];
  readonly partTitles: ReadonlyMap<string, string>;
  readonly workMeta: ReadonlyMap<string, { readonly title: string; readonly state: string }>;
  readonly hasOrrery: boolean;
  readonly orreryObserved: boolean;
  readonly hasTrajectory: boolean;
  readonly trajectoryObserved: boolean;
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

  const quoteBlock = quote !== undefined ? `<blockquote class="goal-quote">“${escapeHtml(quote)}”</blockquote>` : '';

  const parentBlock =
    params.parentLinks.length > 0
      ? `<p><strong>Part of:</strong> ${params.parentLinks
          .map((link) => {
            const pLabel = normalizeLabel(link.label);
            const targetTitle = params.goalTitles.get(link.to) ?? link.to;
            const why = link.why ? ` — ${escapeHtml(link.why)}` : '';
            return `<a href="#${escapeHtml(link.to)}">${escapeHtml(targetTitle)}</a> <span class="label ${pLabel}">${pLabel}</span>${why}`;
          })
          .join('; ')}</p>`
      : '';

  // Realized by (orrery -> polaris)
  let realizedHtml: string;
  if (params.realizesLinks.length > 0) {
    const items = params.realizesLinks.map((link) => {
      const linkLabel = normalizeLabel(link.label);
      const partTitle = params.partTitles.get(link.from) ?? link.from;
      const why = link.why ? ` — ${escapeHtml(link.why)}` : '';
      return `<li data-link="${escapeHtml(link.from)} ${escapeHtml(link.relation)} ${escapeHtml(link.to)}"><a href="../orrery/index.html#${escapeHtml(link.from)}">${escapeHtml(partTitle)}</a> <span class="entity-id">${escapeHtml(link.from)}</span> <span class="label ${linkLabel}">${linkLabel}</span>${why}</li>`;
    });
    realizedHtml = renderFoldableLinkList(items, 'realizing parts');
  } else if (!params.hasOrrery) {
    realizedHtml = '<p class="muted"><span class="label unknown">unknown</span> — Orrery data file not yet available.</p>';
  } else if (!params.orreryObserved) {
    realizedHtml = '<p class="muted"><span class="label unknown">unknown</span> — Orrery had no read or partial sources.</p>';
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
      const linkLabel = normalizeLabel(link.label);
      const meta = params.workMeta.get(link.from);
      const workTitle = meta?.title ?? link.from;
      const workState = meta?.state ?? 'unknown';
      const why = link.why ? ` — ${escapeHtml(link.why)}` : '';
      return `<li data-link="${escapeHtml(link.from)} ${escapeHtml(link.relation)} ${escapeHtml(link.to)}"><a href="../trajectory/index.html#${escapeHtml(link.from)}">${escapeHtml(workTitle)}</a> <span class="entity-id">${escapeHtml(link.from)}</span> <span class="work-state">${escapeHtml(workState)}</span> <span class="label ${linkLabel}">${linkLabel}</span>${why}</li>`;
    });
    servedHtml = renderFoldableLinkList(items, 'serving work items');
  } else if (!params.hasTrajectory) {
    servedHtml = '<p class="muted"><span class="label unknown">unknown</span> — Trajectory data file not yet available.</p>';
  } else if (!params.trajectoryObserved) {
    servedHtml = '<p class="muted"><span class="label unknown">unknown</span> — Trajectory had no read or partial sources.</p>';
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
        <div class="goal-links-group">
          <h4>Realized by</h4>
          ${realizedHtml}
        </div>
        <div class="goal-links-group">
          <h4>Served by</h4>
          ${servedHtml}
        </div>
      </article>`;
}

function renderSourcesSection(polaris: SurfaceRecord): string {
  const cov = polaris.coverage;
  const totalDisplay = cov.total === null ? '<span class="label unknown">unknown</span>' : String(cov.total);
  const leftOutHtml =
    cov.leftOut && cov.leftOut.length > 0
      ? `<ul>${cov.leftOut
          .map((item) => `<li><strong>${escapeHtml(item.what)}:</strong> ${escapeHtml(item.why)}</li>`)
          .join('')}</ul>`
      : '<p class="muted">Nothing explicitly left out.</p>';

  const rows = polaris.sources.map((src) => {
    const statusBadge =
      src.status === 'read'
        ? '<span class="label observed">observed</span> read'
        : `<span class="label unknown">unknown</span> ${escapeHtml(src.status)}`;
    const details: string[] = [];
    if (src.reason) details.push(src.reason);
    if (src.sha256) details.push(`sha256 ${src.sha256.slice(0, 12)}`);
    if (src.readAt) details.push(`read at ${src.readAt}`);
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
        <table data-polaris-table="sources">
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

function extractSectionSlice(html: string, sectionName: string): string | null {
  const marker = `data-polaris-section="${sectionName}"`;
  const idx = html.indexOf(marker);
  if (idx < 0) return null;
  const openStart = html.lastIndexOf('<section', idx);
  if (openStart < 0) return null;
  let depth = 0;
  let pos = openStart;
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
    pos = m.index + m[0].length;
    void pos;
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
  const svgMatch = /<svg\b[^>]*role="img"[^>]*>[\s\S]*?<\/svg>/iu.exec(html);
  if (svgMatch === null) {
    q2Failures.push('missing accessible inline <svg role="img"> goal hierarchy figure');
  } else {
    if (!/<title\b[^>]*>[\s\S]*?<\/title>/iu.test(svgMatch[0])) {
      q2Failures.push('inline <svg> figure missing accessible <title>');
    }
    if (/\bid="goal:/iu.test(svgMatch[0])) {
      q2Failures.push('inline <svg> must never carry id="goal:..." attributes');
    }
  }
  if (record.entities.length > 0) {
    const tableHtml = extractTableByAttr(html, 'goal-hierarchy');
    if (tableHtml === null) {
      q2Failures.push('missing text-equivalent goal hierarchy table');
    } else {
      const tbodyMatch = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/iu.exec(tableHtml);
      const tbodyHtml = tbodyMatch?.[1] ?? '';
      const rows = [...tbodyHtml.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/giu)].map((m) => m[0]);
      for (const entity of record.entities) {
        const escapedId = escapeHtml(entity.id);
        const row = rows.find((tr) => {
          if (tr.includes(`data-row-entity="${escapedId}"`)) return true;
          const firstCell = /<td\b[^>]*>([\s\S]*?)<\/td>/iu.exec(tr)?.[1] ?? '';
          return firstCell.includes(`#${escapedId}"`) || firstCell.includes(`>${escapedId}<`);
        });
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
    for (const goal of buckets.activeGoals) {
      const article = extractArticleById(activeGoalsSlice, goal.id);
      if (article === null) {
        q2Failures.push(`active goal ${goal.id} missing <article id="${goal.id}"> inside active-goals section`);
        continue;
      }
      if (!htmlContainsText(article, goal.title)) {
        q2Failures.push(`active goal title for ${goal.id} missing inside its <article>`);
      }
      const standing = goalStandingOf(goal);
      if (!article.includes(`standing: ${escapeHtml(standing)}`)) {
        q2Failures.push(`standing "${standing}" for active goal ${goal.id} missing inside its <article>`);
      }
    }
    if (buckets.activeGoals.length === 0 && !activeGoalsSlice.toLowerCase().includes('no active')) {
      q2Failures.push('0 active goals recorded, but active-goals section does not explicitly state that no active goals were recorded');
    }
  }
  checks.push({
    id: 'Q2',
    question: "What does the project promise, and what is each goal's standing?",
    passed: q2Failures.length === 0,
    detail: `Checked ${buckets.activeGoals.length} active goal(s), standings, inline SVG figure, and text-equivalent table rows`,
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
    const hasLimitUnknown = record.unknowns.some((u) => /\b(?:refuse|limit|out of scope|non-?goal)\b/iu.test(`${u.question} ${u.reason}`));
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

  // Q4: Where does every statement come from?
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
  for (const entity of record.entities) {
    const refs = entity.sources ?? [];
    if (entity.label !== 'unknown' && refs.length === 0) {
      q4Failures.push(`entity ${entity.id} has no source references`);
      continue;
    }
    for (const ref of refs) {
      const baseId = ref.split('#')[0] ?? '';
      if (!declaredSourceIds.has(baseId)) {
        q4Failures.push(`entity ${entity.id} references undeclared source ${baseId}`);
      } else {
        const display = formatSourceRefDisplay(ref, sourceLocators);
        if (!htmlContainsText(html, display) && !htmlContainsText(html, ref)) {
          q4Failures.push(`source reference ${ref} for ${entity.id} is not rendered on the page`);
        }
      }
    }
  }
  checks.push({
    id: 'Q4',
    question: 'Where does every statement come from?',
    passed: q4Failures.length === 0,
    detail: `Checked source traceability for ${record.entities.length} entity(ies) across ${record.sources.length} declared source(s)`,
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
  const resolvedOut = path.resolve(outDir);
  const outIntent = resolvePathIntent(resolvedOut);
  const outReal = outIntent.resolved ? outIntent.realPath : resolvedOut;

  const captureRaw = readJsonFile(path.join(outReal, 'data', 'capture.json'));
  if (!captureRaw.ok) return captureRaw;
  const captureValidated = validateCaptureRecord(captureRaw.data);
  if (!captureValidated.ok) return { ok: false, error: `capture.json invalid: ${captureValidated.errors.join('; ')}` };
  const capture: CaptureRecord = captureValidated.value;

  const polarisRaw = readJsonFile(path.join(outReal, 'data', 'polaris.json'));
  if (!polarisRaw.ok) return polarisRaw;
  const polarisValidated = validateSurfaceRecord(polarisRaw.data, 'polaris');
  if (!polarisValidated.ok) return { ok: false, error: `polaris.json invalid: ${polarisValidated.errors.join('; ')}` };
  const polaris: SurfaceRecord = polarisValidated.value;

  if (polaris.revision !== capture.revision) {
    return {
      ok: false,
      error: `polaris.json revision ${JSON.stringify(polaris.revision)} does not match capture.json revision ${JSON.stringify(capture.revision)}`,
    };
  }

  const orrery = readOptionalSurface(outReal, 'orrery', capture.revision);
  const trajectory = readOptionalSurface(outReal, 'trajectory', capture.revision);

  const goalIds = new Set(polaris.entities.map((e) => e.id));
  const goalTitles = new Map(polaris.entities.map((e) => [e.id, e.title]));
  const sourceLocators = new Map(polaris.sources.map((s) => [s.id, s.locator]));

  const parentLinksByGoal = new Map<string, SurfaceLink[]>();
  const primaryParentByGoal = new Map<string, string>();
  for (const link of polaris.links) {
    if (link.relation !== 'part-of') continue;
    if (!goalIds.has(link.from) || !goalIds.has(link.to)) continue;
    const list = parentLinksByGoal.get(link.from) ?? [];
    list.push(link);
    parentLinksByGoal.set(link.from, list);
    if (!primaryParentByGoal.has(link.from)) {
      primaryParentByGoal.set(link.from, link.to);
    }
  }

  const partTitles = new Map<string, string>();
  const realizesByGoal = new Map<string, SurfaceLink[]>();
  let incomingRealizes = 0;
  if (orrery !== null) {
    const partIds = new Set<string>();
    for (const part of orrery.entities) {
      partIds.add(part.id);
      partTitles.set(part.id, part.title);
    }
    for (const link of orrery.links) {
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
  if (trajectory !== null) {
    const workIds = new Set<string>();
    for (const work of trajectory.entities) {
      workIds.add(work.id);
      workMeta.set(work.id, {
        title: work.title,
        state: factString(work, 'state') ?? 'unknown',
      });
    }
    for (const link of trajectory.links) {
      if (link.relation !== 'serves') continue;
      if (!workIds.has(link.from) || !goalIds.has(link.to)) continue;
      const list = servesByGoal.get(link.to) ?? [];
      list.push(link);
      servesByGoal.set(link.to, list);
      incomingServes += 1;
    }
  }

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

  const orreryObserved = hasReadSource(orrery);
  const trajectoryObserved = hasReadSource(trajectory);

  const renderArticle = (entity: SurfaceEntity): string =>
    renderGoalArticle({
      entity,
      sourceLocators,
      parentLinks: parentLinksByGoal.get(entity.id) ?? [],
      goalTitles,
      realizesLinks: realizesByGoal.get(entity.id) ?? [],
      servesLinks: servesByGoal.get(entity.id) ?? [],
      partTitles,
      workMeta,
      hasOrrery: orrery !== null,
      orreryObserved,
      hasTrajectory: trajectory !== null,
      trajectoryObserved,
    });

  const supplementLinked = hasExplanationSupplement(outReal);
  const supplementHtml = supplementLinked
    ? `<aside class="polaris-supplement" aria-label="Opt-in Polaris code explanation supplement">
      <p><strong>Opt-in supplement:</strong> A separate checked-citation <a href="explanation/index.html">code explanation site</a> is available alongside this page. It is an opt-in supplement and does not supply <code>data/polaris.json</code> goals.</p>
    </aside>`
    : '';

  const disagreementsHtml =
    polaris.disagreements.length > 0
      ? `<ul>${polaris.disagreements
          .map((item) => {
            const refs = item.sources
              .map((ref) => `<code>${escapeHtml(formatSourceRefDisplay(ref, sourceLocators))}</code>`)
              .join(', ');
            return `<li>${escapeHtml(item.text)} <span class="muted">(Sources: ${refs})</span></li>`;
          })
          .join('\n        ')}</ul>`
      : '<p class="muted">No disagreements were recorded between the inspected sources.</p>';

  const unknownsHtml =
    polaris.unknowns.length > 0
      ? `<ul>${polaris.unknowns
          .map(
            (item) =>
              `<li><span class="label unknown">unknown</span> <strong>${escapeHtml(item.question)}</strong> — ${escapeHtml(item.reason)}</li>`,
          )
          .join('\n        ')}</ul>`
      : '<p class="muted">No unknowns recorded.</p>';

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

    ${supplementHtml}

    <section data-polaris-section="hierarchy" aria-labelledby="hierarchy-heading">
      <h2 id="hierarchy-heading">How the goals fit together</h2>
      <figure>
        <div class="polaris-figure-wrap">
          ${renderHierarchySvg(capture.project.name, buckets, primaryParentByGoal)}
        </div>
        <figcaption>Hierarchy from project purpose to active promises, with limits and retired goals visually separated in their own band.</figcaption>
      </figure>
      <h3>Goal hierarchy (text equivalent)</h3>
      ${renderHierarchyTable({
        polaris,
        parentByGoal: primaryParentByGoal,
        realizesByGoal,
        servesByGoal,
        orreryObserved,
        trajectoryObserved,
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
      <h2 id="active-goals-heading">Active goals (${buckets.activeGoals.length})</h2>
      ${
        buckets.activeGoals.length > 0
          ? buckets.activeGoals.map(renderArticle).join('\n      ')
          : '<p class="muted">No active outcome or capability goals were recorded from the inspected sources.</p>'
      }
    </section>

    <section class="polaris-limits-section" data-polaris-section="limits" aria-labelledby="limits-heading">
      <h2 id="limits-heading">Limits — what this project will not do (${buckets.limits.length})</h2>
      <p class="muted">Limits are listed apart from active promises and are never counted as unrealized goal gaps.</p>
      ${
        buckets.limits.length > 0
          ? buckets.limits.map(renderArticle).join('\n      ')
          : '<p><span class="label unknown">unknown</span> — No inspected source declared explicit non-goals, prohibitions, or limits.</p>'
      }
    </section>

    ${
      buckets.retiredGoals.length > 0
        ? `<section class="polaris-retired-section" data-polaris-section="retired-goals" aria-labelledby="retired-heading">
      <h2 id="retired-heading">Retired goals (${buckets.retiredGoals.length})</h2>
      <p class="muted">Retired goals are kept apart from active promises and do not count toward active goal gaps.</p>
      ${buckets.retiredGoals.map(renderArticle).join('\n      ')}
    </section>`
        : ''
    }

    ${
      buckets.otherGoals.length > 0
        ? `<section class="polaris-retired-section" data-polaris-section="other-goals" aria-labelledby="other-goals-heading">
      <h2 id="other-goals-heading">Other unclassified goals (${buckets.otherGoals.length})</h2>
      <p class="muted">Entities without a recognized active promise kind are kept apart from active goals.</p>
      ${buckets.otherGoals.map(renderArticle).join('\n      ')}
    </section>`
        : ''
    }

    <section data-polaris-section="disagreements" aria-labelledby="disagreements-heading">
      <h2 id="disagreements-heading">Disagreements between sources</h2>
      ${disagreementsHtml}
    </section>

    <section data-polaris-section="unknowns" aria-labelledby="unknowns-heading">
      <h2 id="unknowns-heading">What this page does not know</h2>
      ${unknownsHtml}
    </section>

    <section data-polaris-section="sources" aria-labelledby="sources-heading">
      <h2 id="sources-heading">Source coverage</h2>
      ${renderSourcesSection(polaris)}
    </section>`;

  const html = renderPageShell({
    capture,
    page: 'polaris',
    title: `${capture.project.name} — Polaris`,
    assetPrefix: '..',
    bodyHtml,
    extraHeadHtml: POLARIS_PAGE_STYLE,
  });

  const readerQuestions = verifyPolarisReaderQuestions(polaris, html);
  const pagePath = path.join(outReal, 'polaris', 'index.html');
  writeFileAtomic(pagePath, html);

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
