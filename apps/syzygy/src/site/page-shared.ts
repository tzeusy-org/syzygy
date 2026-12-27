// Shared HTML rendering helpers and bounded sibling-surface loader for all Syzygy site pages.
import {
  assessOrreryEvidence,
  assessPolarisEvidence,
  assessTrajectoryOpenWorkEvidence,
  hasReadSource,
  readValidatedSurfaceRecord,
  unwrapFact,
  type CaptureRecord,
  type EpistemicLabel,
  type EvidenceAvailability,
  type SurfaceEntity,
  type SurfaceName,
  type SurfaceRecord,
  type SurfaceRecordReadResult,
} from './contract.js';
import { screenSurfaceRecord } from './screen.js';
import { escapeHtml } from './shell.js';

type TypedSurfaceReadResult = SurfaceRecordReadResult;

interface SiblingSurfaceState {
  readonly status: TypedSurfaceReadResult['status'];
  readonly record: SurfaceRecord | null;
  readonly complete: boolean;
  readonly observed: boolean;
  readonly openWorkObserved: boolean;
  readonly availability: EvidenceAvailability | null;
  readonly reason: string | null;
}

interface LinkListItemOptions {
  readonly from: string;
  readonly relation: string;
  readonly to: string;
  readonly href: string;
  readonly title: string;
  readonly targetId: string;
  readonly label: string;
  readonly why?: string;
  readonly stateText?: string;
  readonly extraText?: string;
}

const DEFAULT_FOLD_THRESHOLD = 10;
const MAX_LINK_TITLE_LEN = 160;

/** Normalize an epistemic label string into the closed three-value contract vocabulary. */
export function normalizeLabel(label: string): EpistemicLabel {
  if (label === 'observed' || label === 'inferred' || label === 'unknown') return label;
  return 'unknown';
}

/** Extract a trimmed non-empty string fact (unwrapping wrapped `{ value, label }` facts), returning `fallback` when absent. */
export function factString(entity: SurfaceEntity, key: string): string | undefined;
export function factString(entity: SurfaceEntity, key: string, fallback: string): string;
export function factString(entity: SurfaceEntity, key: string, fallback?: string): string | undefined {
  const value = unwrapFact(entity.facts[key]);
  if (typeof value === 'string' && value.trim().length > 0) return value.trim();
  return fallback;
}

/** Render a standardized `<li data-link="...">` item shared across Polaris, Orrery, and Trajectory pages. */
export function renderLinkListItem(opts: LinkListItemOptions): string {
  const linkLabel = normalizeLabel(opts.label);
  const dataAttr = `${escapeHtml(opts.from)} ${escapeHtml(opts.relation)} ${escapeHtml(opts.to)}`;
  const boundedTitle = truncateSvgText(opts.title, MAX_LINK_TITLE_LEN);
  const stateHtml =
    opts.stateText !== undefined && opts.stateText.trim().length > 0
      ? ` <span class="work-state">${escapeHtml(opts.stateText.trim())}</span>`
      : '';
  const whyHtml =
    opts.why !== undefined && opts.why.trim().length > 0
      ? ` — ${escapeHtml(opts.why.trim())}`
      : '';
  const extraHtml =
    opts.extraText !== undefined && opts.extraText.trim().length > 0
      ? ` <span class="muted">${escapeHtml(opts.extraText.trim())}</span>`
      : '';
  return `<li data-link="${dataAttr}"><a href="${escapeHtml(opts.href)}">${escapeHtml(boundedTitle)}</a> <span class="entity-id">${escapeHtml(opts.targetId)}</span>${stateHtml} <span class="label ${linkLabel}">${linkLabel}</span>${whyHtml}${extraHtml}</li>`;
}

/** Collapse whitespace and truncate SVG text cleanly to `maxChars`. */
export function truncateSvgText(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/gu, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

/** Format a source ref (`sourceId#anchor`) with its declared human locator when available. */
export function formatSourceRefDisplay(ref: string, sourceLocators: ReadonlyMap<string, string>): string {
  const hashIdx = ref.indexOf('#');
  const baseId = hashIdx >= 0 ? ref.slice(0, hashIdx) : ref;
  const anchor = hashIdx >= 0 ? ref.slice(hashIdx) : '';
  const locator = sourceLocators.get(baseId);
  if (locator === undefined) return ref;
  return `${locator} (${baseId}${anchor})`;
}

/** Render a link list, folding past `foldThreshold` (default 10) inside `<details class="folded-links">` with exact count. */
export function renderFoldableLinkList(
  itemsHtml: readonly string[],
  noun: string,
  foldThreshold = DEFAULT_FOLD_THRESHOLD,
): string {
  if (itemsHtml.length > foldThreshold) {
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

/** Wrap a table in a keyboard-focusable horizontally scrollable region (`tabindex="0" role="region"`). */
export function renderTableWrap(tableHtml: string, ariaLabel: string): string {
  return `<div class="table-wrap" tabindex="0" role="region" aria-label="${escapeHtml(ariaLabel)}">
        ${tableHtml}
      </div>`;
}

/** Wrap an inline SVG figure in a keyboard-focusable horizontally scrollable region (`tabindex="0" role="region"`). */
export function renderFigureWrap(svgHtml: string, ariaLabel: string): string {
  return `<div class="figure-wrap" tabindex="0" role="region" aria-label="${escapeHtml(ariaLabel)}">
          ${svgHtml}
        </div>`;
}

/** Render the unified Source Coverage section (shown/total/rule, left-out list, and sources table). */
export function renderSourcesSection(record: SurfaceRecord, tableAttr?: string): string {
  const cov = record.coverage;
  const totalDisplay = cov.total === null ? '<span class="label unknown">unknown</span>' : String(cov.total);
  const leftOutHtml =
    cov.leftOut && cov.leftOut.length > 0
      ? `<ul>${cov.leftOut
          .map((item) => `<li><strong>${escapeHtml(item.what)}:</strong> ${escapeHtml(item.why)}</li>`)
          .join('')}</ul>`
      : '<p class="muted">Nothing explicitly left out.</p>';

  const rows = record.sources.map((src) => {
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

  const attrSuffix = tableAttr ? ` ${tableAttr}` : '';
  const tableHtml = `<table${attrSuffix}>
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
        </table>`;

  return `<p><strong>Shown:</strong> ${cov.shown} · <strong>Total:</strong> ${totalDisplay} · <strong>Rule:</strong> ${escapeHtml(cov.rule)}</p>
      <h3>Left out</h3>
      ${leftOutHtml}
      ${renderTableWrap(tableHtml, 'Sources inspected')}`;
}

/** Render the unified Disagreements section with locator-enriched source references. */
export function renderDisagreementsSection(
  record: SurfaceRecord,
  emptyText = 'No disagreements between inspected sources were recorded.',
): string {
  if (record.disagreements.length === 0) {
    return `<p class="muted">${escapeHtml(emptyText)}</p>`;
  }
  const sourceLocators = new Map(record.sources.map((s) => [s.id, s.locator]));
  const items = record.disagreements.map((d) => {
    const refs = d.sources
      .map((ref) => `<code>${escapeHtml(formatSourceRefDisplay(ref, sourceLocators))}</code>`)
      .join(', ');
    return `<li>${escapeHtml(d.text)} <span class="muted">(${refs})</span></li>`;
  });
  return `<ul class="disagreement-list">
        ${items.join('\n        ')}
      </ul>`;
}

/** Render the unified Unknowns section (`<strong>Question</strong> <span class="label unknown">unknown</span> — Reason`). */
export function renderUnknownsSection(
  record: SurfaceRecord,
  emptyText = 'No explicit unknowns recorded.',
): string {
  if (record.unknowns.length === 0) {
    return `<p class="muted">${escapeHtml(emptyText)}</p>`;
  }
  const items = record.unknowns.map(
    (u) =>
      `<li><strong>${escapeHtml(u.question)}</strong> <span class="label unknown">unknown</span> — ${escapeHtml(u.reason)}</li>`,
  );
  return `<ul class="unknown-list">
        ${items.join('\n        ')}
      </ul>`;
}

/**
 * Load and validate `<outReal>/data/<surface>.json` with distinct typed failure states
 * (`missing`, `invalid`, `revision-mismatch`, `capture-mismatch`) so pages render specific truthful diagnostics.
 */
export function readTypedSurfaceRecord(
  outReal: string,
  surface: SurfaceName,
  expected: Pick<CaptureRecord, 'revision' | 'captureId'>,
): TypedSurfaceReadResult {
  return readValidatedSurfaceRecord(outReal, surface, expected);
}

/**
 * Unified bounded sibling-surface loader enforcing symlink containment, contract validation,
 * revision and capture-generation match, SEC-5 publication screening, and complete evidence assessment
 * (`complete` and `observed` are both `availability.kind === 'complete'`) so unaligned or incomplete
 * siblings are never mistaken for complete populations while `record` remains available when read/partial
 * sources exist so pages can still render existing cross-surface links alongside an explicit unknown disclosure.
 */
export function readSiblingSurface(
  outReal: string,
  surface: SurfaceName,
  expected: Pick<CaptureRecord, 'revision' | 'captureId'>,
): SiblingSurfaceState {
  const loaded = readTypedSurfaceRecord(outReal, surface, expected);
  if (loaded.status !== 'ok') {
    return {
      status: loaded.status,
      record: null,
      complete: false,
      observed: false,
      openWorkObserved: false,
      availability: null,
      reason: loaded.reason,
    };
  }
  const screened = screenSurfaceRecord(loaded.record).record;
  const anyReadSource = hasReadSource(screened);
  if (!anyReadSource) {
    const surfaceLabel = surface === 'polaris' ? 'Polaris' : surface === 'orrery' ? 'Orrery' : 'Trajectory';
    const noneReadReason = `${surfaceLabel} had no read or partial sources.`;
    return {
      status: 'ok',
      record: null,
      complete: false,
      observed: false,
      openWorkObserved: false,
      availability: { kind: 'none-read', reason: noneReadReason },
      reason: noneReadReason,
    };
  }
  const availability =
    surface === 'trajectory'
      ? assessTrajectoryOpenWorkEvidence(screened)
      : surface === 'orrery'
        ? assessOrreryEvidence(screened)
        : assessPolarisEvidence(screened);
  const complete = availability.kind === 'complete';
  const openWorkObserved = surface === 'trajectory' ? complete : true;
  return {
    status: 'ok',
    record: screened,
    complete,
    observed: complete,
    openWorkObserved,
    availability,
    reason: complete ? null : availability.reason,
  };
}

/** Return a truthful, status-specific diagnostic when a sibling surface is unavailable or incomplete, or `null` when complete. */
export function formatSiblingUnavailableReason(
  surfaceLabel: string,
  state: SiblingSurfaceState,
  options?: { readonly requireOpenWork?: boolean },
): string | null {
  if (state.status === 'missing') {
    return `${surfaceLabel} data file has not been generated yet.`;
  }
  if (state.status === 'revision-mismatch') {
    return `${surfaceLabel} data file revision does not match the pinned capture revision.`;
  }
  if (state.status === 'capture-mismatch') {
    return `${surfaceLabel} data file belongs to a different capture generation than data/capture.json.`;
  }
  if (state.status === 'invalid') {
    return `${surfaceLabel} data file is invalid (${state.reason ?? 'contract validation failed'}).`;
  }
  if (state.availability !== null && state.availability.kind !== 'complete') {
    return state.availability.reason;
  }
  if (!state.complete || !state.observed) {
    return state.reason ?? `${surfaceLabel} had no read or partial sources.`;
  }
  if (options?.requireOpenWork === true && !state.openWorkObserved) {
    return 'No open-work tracker was read.';
  }
  return null;
}
