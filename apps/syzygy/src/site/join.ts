// `syzygy site join`: read capture.json and the three surface records, compute the four
// contract gaps, and render `<out>/index.html` using the shared visual shell.
import * as path from 'node:path';
import {
  detectSiteCompanions,
  type InteractiveCompanion,
  type SiteCompanions,
} from './companions.js';
import {
  OWNER_RULING_TRACKED_READS,
  SURFACES,
  computeGaps,
  detectSurfacePagesPresent,
  loadValidatedSiteCapture,
  readValidatedSurfaceRecord,
  writeSiteFileAtomic,
  type CaptureRecord,
  type EpistemicLabel,
  type GapMetric,
  type SurfaceName,
  type SurfaceRecord,
  type SurfaceSource,
} from './contract.js';
import { normalizeLabel, renderFoldableLinkList, renderTableWrap } from './page-shared.js';
import { screenCaptureMetadata, screenSurfaceRecord } from './screen.js';
import { escapeHtml, renderPageShell } from './shell.js';

export interface JoinResult {
  readonly ok: true;
  readonly outDir: string;
  readonly indexPath: string;
  readonly headline: { readonly text: string; readonly label: EpistemicLabel };
  readonly gaps: readonly GapMetric[];
  readonly surfaces: Readonly<Record<SurfaceName, { readonly headline: string; readonly entities: number; readonly links: number }>>;
}

interface JoinError {
  readonly ok: false;
  readonly exitCode?: 1 | 2;
  readonly error: string;
}

const SURFACE_META: Readonly<Record<SurfaceName, { readonly title: string; readonly question: string; readonly state: string }>> = {
  polaris: { title: 'Polaris', question: 'What is this project meant to become?', state: 'Desired' },
  trajectory: { title: 'Trajectory', question: 'What work is under way, and what does it lead to?', state: 'Execution' },
  orrery: { title: 'Orrery', question: 'What exists today, and where?', state: 'Observed' },
};

function formatPercent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

/** Format a gap card's expected share percentage (`"50%"`), or `null` when unknown or zero-denominator (`n/a`). */
export function formatGapSharePercent(gap: Pick<GapMetric, 'count' | 'total' | 'share'>): string | null {
  if (gap.count === 'unknown' || typeof gap.total !== 'number' || gap.total <= 0 || gap.share === null) {
    return null;
  }
  return formatPercent(gap.share);
}

/** Compute the canonical Overview `[data-headline]` text and label from computed gaps (shared with Check 6). */
export function formatOverviewHeadline(gaps: readonly GapMetric[]): { readonly text: string; readonly label: EpistemicLabel } {
  const unknownGaps = gaps.filter((gap) => gap.count === 'unknown' || gap.total === 'unknown');
  const knownNonZero = gaps.filter(
    (gap): gap is GapMetric & { readonly count: number; readonly total: number; readonly share: number } =>
      typeof gap.count === 'number' && typeof gap.total === 'number' && gap.share !== null && gap.count > 0,
  );
  if (knownNonZero.length > 0) {
    const top = [...knownNonZero].sort((a, b) => (b.share !== a.share ? b.share - a.share : b.count - a.count))[0]!;
    const suffix = unknownGaps.length > 0 ? ` (${unknownGaps.length} other gap measure(s) unknown).` : '.';
    return {
      text: `Largest gap: ${top.count} of ${top.total} (${formatPercent(top.share)}) — ${top.label.toLowerCase()}${suffix}`,
      label: 'observed',
    };
  }
  if (unknownGaps.length > 0) {
    return {
      text: `${unknownGaps.length} of ${gaps.length} gap measure(s) are unknown because a contributing surface lacked required read sources.`,
      label: 'unknown',
    };
  }
  const totalPopulation = gaps.reduce((sum, gap) => sum + (typeof gap.total === 'number' ? gap.total : 0), 0);
  if (totalPopulation === 0) {
    return {
      text: 'No active goals, product parts, or open work items were recorded, so gap shares are unknown.',
      label: 'unknown',
    };
  }
  const goalTotal = gaps[0]!.total;
  const partTotal = gaps[2]!.total;
  const workTotal = gaps[3]!.total;
  return {
    text: `0 recorded gaps across ${goalTotal} active goal(s), ${partTotal} product part(s), and ${workTotal} open work item(s).`,
    label: 'observed',
  };
}

function renderGapCard(gap: GapMetric): string {
  if (gap.count === 'unknown') {
    const totalDisplay = gap.total === 'unknown' ? '<span class="label unknown">unknown</span>' : String(gap.total);
    return `<article class="gap-card" data-gap="${gap.key}" data-count="unknown" data-total="${String(gap.total)}">
          <h3>${escapeHtml(gap.label)}</h3>
          <p class="gap-stat"><span class="label unknown">unknown</span> / ${totalDisplay}</p>
          <p class="muted">${escapeHtml(gap.unknownReason ?? 'Contributing source was not read.')}</p>
        </article>`;
  }
  const pct = formatGapSharePercent(gap) ?? 'n/a';
  const itemLines = gap.items.map(
    (item) =>
      `<li><a href="${item.surface}/index.html#${escapeHtml(item.id)}">${escapeHtml(item.title)}</a> <span class="entity-id">${escapeHtml(item.id)}</span></li>`,
  );
  const itemsHtml =
    itemLines.length === 0
      ? '<p class="muted">None recorded in this gap.</p>'
      : renderFoldableLinkList(itemLines, 'unlinked items');

  return `<article class="gap-card" data-gap="${gap.key}" data-count="${gap.count}" data-total="${String(gap.total)}">
          <h3>${escapeHtml(gap.label)}</h3>
          <p class="gap-stat">${gap.count} / ${String(gap.total)} <span class="gap-share">(${pct})</span></p>
          <p class="muted">${escapeHtml(gap.listedApartNote)}</p>
          ${itemsHtml}
        </article>`;
}

function companionForSurface(companions: SiteCompanions, surface: SurfaceName): InteractiveCompanion | null {
  if (surface === 'polaris') return companions.polarisFolio;
  if (surface === 'trajectory') return companions.trajectoryAtlas;
  return companions.orreryCity;
}

function renderSurfaceCards(
  records: Readonly<Record<SurfaceName, SurfaceRecord>>,
  companions: SiteCompanions,
): string {
  const order: readonly SurfaceName[] = ['polaris', 'trajectory', 'orrery'];
  return order
    .map((surface) => {
      const record = records[surface];
      const meta = SURFACE_META[surface];
      const label = normalizeLabel(record.headline.label);
      const totalStr = record.coverage.total === null ? 'unknown total' : `${record.coverage.total} total`;
      const companion = companions.all.length > 0 ? companionForSurface(companions, surface) : null;
      const actionsHtml =
        companion !== null
          ? `<p class="surface-card-actions"><a class="companion-cta" href="${escapeHtml(companion.relPath)}">Open ${escapeHtml(companion.title)} &rarr;</a> <a href="${surface}/index.html">Open ${meta.title} ledger</a></p>`
          : `<p><a href="${surface}/index.html">Open ${meta.title} page</a></p>`;
      return `<article class="surface-card">
          <h3><a href="${surface}/index.html">${meta.title}</a> <span class="muted">(${meta.state})</span></h3>
          <p class="muted">${escapeHtml(meta.question)}</p>
          <p>${escapeHtml(record.headline.text)} <span class="label ${label}">${label}</span></p>
          <p class="muted">${record.entities.length} recorded entities · ${record.links.length} links · shown ${record.coverage.shown} (${totalStr})</p>
          ${actionsHtml}
        </article>`;
    })
    .join('\n        ');
}

function renderSourceCoverage(records: Readonly<Record<SurfaceName, SurfaceRecord>>): string {
  const rows: { readonly surface: SurfaceName; readonly source: SurfaceSource }[] = [];
  for (const surface of ['polaris', 'trajectory', 'orrery'] as const) {
    for (const source of records[surface].sources) {
      rows.push({ surface, source });
    }
  }
  const readCount = rows.filter((row) => row.source.status === 'read').length;
  const nonReadRows = rows.filter((row) => row.source.status !== 'read');

  const coverageRows = (['polaris', 'trajectory', 'orrery'] as const)
    .map((surface) => {
      const cov = records[surface].coverage;
      const totalText = cov.total === null ? '<span class="label unknown">unknown</span>' : String(cov.total);
      const leftOutText = cov.leftOut && cov.leftOut.length > 0
        ? cov.leftOut.map((item) => `${item.what} (${item.why})`).join('; ')
        : 'none listed';
      return `<tr>
              <td><a href="${surface}/index.html">${SURFACE_META[surface].title}</a></td>
              <td>${cov.shown}</td>
              <td>${totalText}</td>
              <td>${escapeHtml(cov.rule)}</td>
              <td>${escapeHtml(leftOutText)}</td>
            </tr>`;
    })
    .join('\n            ');

  const sourceTableRows = rows
    .map(({ surface, source }) => {
      const statusBadge = source.status === 'read'
        ? '<span class="label observed">observed</span> read'
        : `<span class="label unknown">unknown</span> ${escapeHtml(source.status)}`;
      const details: string[] = [];
      if (source.reason) details.push(source.reason);
      if (source.readAt) details.push(`read at ${source.readAt}`);
      if (source.sha256) details.push(`sha256 ${source.sha256.slice(0, 12)}`);
      return `<tr>
              <td>${SURFACE_META[surface].title}</td>
              <td><code>${escapeHtml(source.id)}</code></td>
              <td>${escapeHtml(source.locator)}</td>
              <td>${statusBadge}</td>
              <td>${escapeHtml(details.join(' · ') || '—')}</td>
            </tr>`;
    })
    .join('\n            ');

  const coverageTable = `<table>
          <thead>
            <tr>
              <th scope="col">Surface</th>
              <th scope="col">Shown</th>
              <th scope="col">Total</th>
              <th scope="col">Selection rule</th>
              <th scope="col">Left out</th>
            </tr>
          </thead>
          <tbody>
            ${coverageRows}
          </tbody>
        </table>`;

  const sourceTable = `<table>
          <thead>
            <tr>
              <th scope="col">Surface</th>
              <th scope="col">Source ID</th>
              <th scope="col">Locator</th>
              <th scope="col">Status</th>
              <th scope="col">Reason / timing</th>
            </tr>
          </thead>
          <tbody>
            ${sourceTableRows}
          </tbody>
        </table>`;

  return `<p>Across all three surfaces: <strong>${readCount}</strong> source(s) read, <strong>${nonReadRows.length}</strong> non-read (partial, absent, unreadable, withheld, or not attempted).</p>
      ${renderTableWrap(coverageTable, 'Surface coverage summary')}
      ${renderTableWrap(sourceTable, 'Sources inspected across all surfaces')}`;
}

function renderDisclosure(capture: CaptureRecord): string {
  const isLocalNoModel = capture.madeBy.provider === 'none';
  let readingDisclosure: string;
  if (isLocalNoModel) {
    readingDisclosure =
      capture.project.kind === 'git'
        ? `Built locally without invoking a model; tracked files were read directly at the pinned commit under owner ruling <code>${OWNER_RULING_TRACKED_READS}</code>, untracked and ignored files were left unread, and published outputs were screened under SEC-5.`
        : 'Built locally without invoking a model from a plain folder after explicit user agreement (<code>--allow-folder</code>); credential-bearing paths were withheld and published outputs were screened under SEC-5.';
  } else {
    const providerHtml = `<code>${escapeHtml(capture.madeBy.provider)}</code>`;
    readingDisclosure =
      capture.project.kind === 'git'
        ? `Sessions read version-controlled tracked files directly at the pinned commit without secret screening under owner ruling <code>${OWNER_RULING_TRACKED_READS}</code>. Untracked and ignored files were left unread; what was read may have reached the declared provider (${providerHtml}), and published outputs were screened under SEC-5.`
        : `This site was built from a plain folder without Git version control after explicit user agreement (<code>--allow-folder</code>). Files were read without secret screening and may have reached the declared provider (${providerHtml}); published outputs were screened under SEC-5.`;
  }

  const uncommittedText =
    capture.project.kind === 'folder'
      ? 'Not applicable (plain folder without Git).'
      : capture.uncommitted === null
        ? 'Unknown — one or more tracked credential-bearing files matched index size and were not opened under SEC-5.'
        : `${capture.uncommitted} changed or untracked file(s) excluded from the pinned snapshot.`;

  const behindText = capture.behindRemote === null
    ? 'Not applicable (plain folder without Git).'
    : capture.behindRemote === 'unknown'
      ? 'Unknown — remote default branch could not be compared without fetching.'
      : capture.behindRemote === 0
        ? '0 commits behind the remote default branch at capture time.'
        : `${capture.behindRemote} commit(s) on the remote default branch not present in the pinned revision.`;

  return `<div class="disclosure-box">
        <dl>
          <dt><strong>Tool</strong></dt>
          <dd>${escapeHtml(capture.madeBy.tool)}</dd>
          <dt><strong>Model provider</strong></dt>
          <dd>${escapeHtml(capture.madeBy.provider)}</dd>
          <dt><strong>Source reading disclosure</strong></dt>
          <dd>${readingDisclosure}</dd>
          <dt><strong>Uncommitted files left out</strong></dt>
          <dd>${escapeHtml(uncommittedText)}</dd>
          <dt><strong>Commits only on remote</strong></dt>
          <dd>${escapeHtml(behindText)}</dd>
        </dl>
      </div>`;
}

/** Read the four site JSON files in `outDir` and write `<outDir>/index.html`. */
export function joinSite(outDir: string): JoinResult | JoinError {
  const loadedCapture = loadValidatedSiteCapture(outDir, undefined, { requireWritable: true });
  if (!loadedCapture.ok) return { ok: false, exitCode: loadedCapture.exitCode, error: loadedCapture.error };
  const { outReal } = loadedCapture;
  const rawCapture = loadedCapture.capture;
  const capture = screenCaptureMetadata(rawCapture).capture;

  const surfaceRecords: Partial<Record<SurfaceName, SurfaceRecord>> = {};
  for (const surface of SURFACES) {
    const loaded = readValidatedSurfaceRecord(outReal, surface, rawCapture);
    if (loaded.status !== 'ok') {
      return { ok: false, exitCode: 2, error: loaded.reason };
    }
    surfaceRecords[surface] = screenSurfaceRecord(loaded.record).record;
  }

  const polaris = surfaceRecords.polaris!;
  const orrery = surfaceRecords.orrery!;
  const trajectory = surfaceRecords.trajectory!;
  const records: Readonly<Record<SurfaceName, SurfaceRecord>> = { polaris, orrery, trajectory };

  const pagesPresent = detectSurfacePagesPresent(outReal, capture);
  const companions = detectSiteCompanions(outReal);

  const gaps = computeGaps(polaris, orrery, trajectory, { pagesPresent });
  const headline = formatOverviewHeadline(gaps);

  const bodyHtml = `    <section class="headline-panel" aria-labelledby="front-heading">
      <h1 id="front-heading">${escapeHtml(capture.project.name)} — Project Overview</h1>
      <p class="headline-question">Where do desired goals, work in progress, and observed code disagree or fall silent?</p>
      <p class="headline-answer" data-headline>${escapeHtml(headline.text)} <span class="label ${headline.label}">${headline.label}</span></p>
      <p class="muted">Counts describe what is recorded in the three data files. A missing link does not prove a missing feature.</p>
    </section>

    <section aria-labelledby="surfaces-heading">
      <h2 id="surfaces-heading">Three surfaces</h2>
      <div class="card-grid">
        ${renderSurfaceCards(records, companions)}
      </div>
    </section>

    <section aria-labelledby="gaps-heading">
      <h2 id="gaps-heading">Gaps between surfaces</h2>
      <div class="card-grid">
        ${gaps.map(renderGapCard).join('\n        ')}
      </div>
    </section>

    <section aria-labelledby="coverage-heading">
      <h2 id="coverage-heading">Source coverage</h2>
      ${renderSourceCoverage(records)}
    </section>

    <section aria-labelledby="made-heading">
      <h2 id="made-heading">How this site was made</h2>
      ${renderDisclosure(capture)}
    </section>`;

  const html = renderPageShell({
    capture,
    page: 'front',
    title: `${capture.project.name} — Syzygy Site`,
    assetPrefix: '.',
    bodyHtml,
    companions,
  });

  const indexPath = path.join(outReal, 'index.html');
  try {
    writeSiteFileAtomic(outReal, 'index.html', html);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }

  return {
    ok: true,
    outDir: outReal,
    indexPath,
    headline,
    gaps,
    surfaces: {
      polaris: { headline: polaris.headline.text, entities: polaris.entities.length, links: polaris.links.length },
      orrery: { headline: orrery.headline.text, entities: orrery.entities.length, links: orrery.links.length },
      trajectory: { headline: trajectory.headline.text, entities: trajectory.entities.length, links: trajectory.links.length },
    },
  };
}
