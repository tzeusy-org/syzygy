// Detection and shared HTML helpers for optional offline interactive companion views
// living inside `<out>/` (`polaris/folio/index.html`, `orrery/city/index.html`,
// `trajectory/atlas/index.html`). Strictly symlink-contained inside `outReal`.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resolvePathIntent } from '../path-intent.js';
import { isWithinPath, type SurfaceName } from './contract.js';

function escapeCompanionHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export interface InteractiveCompanion {
  readonly id: 'folio' | 'city' | 'atlas';
  readonly surface: SurfaceName;
  readonly relPath: string;
  readonly surfaceLocalHref: string;
  readonly shortLabel: string;
  readonly title: string;
  readonly description: string;
}

export interface SiteCompanions {
  readonly polarisFolio: InteractiveCompanion | null;
  readonly orreryCity: InteractiveCompanion | null;
  readonly trajectoryAtlas: InteractiveCompanion | null;
  readonly all: readonly InteractiveCompanion[];
}

const COMPANION_SPECS: readonly InteractiveCompanion[] = [
  {
    id: 'folio',
    surface: 'polaris',
    relPath: 'polaris/folio/index.html',
    surfaceLocalHref: 'folio/index.html',
    shortLabel: 'Folio',
    title: 'Polaris Folio',
    description: 'Interactive editorial walkthrough with layered diagrams, trace scenarios, and synchronized Code Desk.',
  },
  {
    id: 'atlas',
    surface: 'trajectory',
    relPath: 'trajectory/atlas/index.html',
    surfaceLocalHref: 'atlas/index.html',
    shortLabel: 'Work Atlas',
    title: 'Trajectory Work Atlas',
    description: 'Interactive dependency graph, roadmap, workbench, and RDF ledger projected from the same pinned snapshot.',
  },
  {
    id: 'city',
    surface: 'orrery',
    relPath: 'orrery/city/index.html',
    surfaceLocalHref: 'city/index.html',
    shortLabel: '3D City',
    title: 'Orrery 3D Codebase City',
    description: 'Interactive WebGL codebase city with capability districts, metric lenses, timelapse, and 1:1 tabular parity.',
  },
];

function hasContainedFile(outReal: string, relPath: string): boolean {
  const candidate = path.join(outReal, ...relPath.split('/'));
  const intent = resolvePathIntent(candidate);
  if (!intent.resolved || !isWithinPath(outReal, intent.realPath)) return false;
  try {
    return fs.statSync(intent.realPath).isFile();
  } catch {
    return false;
  }
}

/** Detect which optional interactive companion views exist safely inside `outDir`. */
export function detectSiteCompanions(outDir: string): SiteCompanions {
  const rootIntent = resolvePathIntent(path.resolve(outDir));
  if (!rootIntent.resolved) {
    return { polarisFolio: null, orreryCity: null, trajectoryAtlas: null, all: [] };
  }
  const outReal = rootIntent.realPath;

  let polarisFolio: InteractiveCompanion | null = null;
  let orreryCity: InteractiveCompanion | null = null;
  let trajectoryAtlas: InteractiveCompanion | null = null;
  const all: InteractiveCompanion[] = [];

  for (const spec of COMPANION_SPECS) {
    if (!hasContainedFile(outReal, spec.relPath)) continue;
    all.push(spec);
    if (spec.id === 'folio') polarisFolio = spec;
    else if (spec.id === 'city') orreryCity = spec;
    else if (spec.id === 'atlas') trajectoryAtlas = spec;
  }

  return { polarisFolio, orreryCity, trajectoryAtlas, all };
}

/** Compute a relative site href to `companion` from either the front page or a surface page. */
export function companionHref(
  assetPrefix: '.' | '..',
  page: 'front' | SurfaceName,
  companion: InteractiveCompanion,
): string {
  if (assetPrefix === '.') return companion.relPath;
  if (page === companion.surface) return companion.surfaceLocalHref;
  return `../${companion.relPath}`;
}

/** Render a prominent, accessible banner linking a surface ledger page to its interactive companion view. */
export function renderInteractiveCompanionBanner(companion: InteractiveCompanion): string {
  return `<aside class="companion-banner" data-companion="${escapeCompanionHtml(companion.id)}" aria-label="${escapeCompanionHtml(companion.title)} interactive view">
      <div class="companion-banner-copy">
        <p class="companion-banner-title"><strong>Interactive view available: ${escapeCompanionHtml(companion.title)}</strong></p>
        <p class="muted">${escapeCompanionHtml(companion.description)} The evidence ledger below remains the contract record for every entity, link, and source.</p>
      </div>
      <a class="companion-cta" href="${escapeCompanionHtml(companion.surfaceLocalHref)}">Open ${escapeCompanionHtml(companion.title)} &rarr;</a>
    </aside>`;
}
