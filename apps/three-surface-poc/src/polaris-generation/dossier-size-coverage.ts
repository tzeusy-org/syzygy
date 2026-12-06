import type { LocalAtlas, LocalSizeBand, LocalSizeMap, LocalSizePart, LocalSizeState } from '@syzygy/polaris-generation-core/live';
import { atlasLine } from './dossier-atlas.js';
import { BASIS_HEAD, basisCell, basisNote, type Basis } from './dossier-basis.js';
import { escapeHtml as escape } from './draft-preview.js';

/** The size and coverage reference page (REQ-polaris-generation-034 version 2.70, syzygy-3efd.47): the pinned tree in first-party bytes,
 * its three coverage bands, the size tier and the parts, so a reader can see how much of the first-party code the authoring session reports
 * reading. Vendored and generated files, symbolic links and submodules are counted apart and in no band. A figure with no evidence is shown
 * as Unknown, never as zero; a private repository reads no size. Pure; no script. */

export const SIZE_COVERAGE_PAGE = { path: 'reference/coverage.html', title: 'Size and coverage' } as const;

type Derived = Extract<LocalSizeMap, { state: 'derived' }>;

const UNKNOWN_REASON = 'source-uncaptured-or-unreachable';
const unknownCell = (): string => `<td data-epistemic="unknown" data-unknown-reason="${UNKNOWN_REASON}">Unknown</td>`;

/** A byte figure's cell: Unknown where null, `at least` where its state makes it a floor, otherwise the count with no separator. */
function bytesCell(bytes: number | null, state: LocalSizeState, over = false): string {
  if (bytes === null) return unknownCell();
  const value = state === 'partial' ? `at least ${bytes}` : `${bytes}`;
  return `<td>${over ? `${value}, over the bound` : value}</td>`;
}

/** A band's share of the total as a percentage rounded half up to one decimal place, in integers so no binary fraction moves a tie, where
 * both are complete and the total is not 0; otherwise Unknown. */
function shareCell(band: { readonly bytes: number | null; readonly state: LocalSizeState }, total: Derived['total']): string {
  if (band.state !== 'complete' || total.state !== 'complete' || band.bytes === null || total.bytes === null || total.bytes === 0) return unknownCell();
  const tenths = Math.floor((band.bytes * 2000 + total.bytes) / (2 * total.bytes));
  return `<td>${Math.floor(tenths / 10)}.${tenths % 10}%</td>`;
}

const BANDS: readonly { readonly key: keyof Derived['bands']; readonly name: string }[] = [
  { key: 'deep-read', name: 'Deep-read' },
  { key: 'derived-only', name: 'Derived-only' },
  { key: 'withheld', name: 'Withheld' },
];

function bandRow(name: string, key: string, band: LocalSizeBand, total: Derived['total'], basis: Basis): string {
  return `<tr data-size-band="${key}"><th scope="row">${escape(name)}</th>${band.files === null ? unknownCell() : `<td>${band.files}</td>`}${bytesCell(band.bytes, band.state)}${shareCell(band, total)}${basisCell(basis)}</tr>`;
}

function partRow(part: LocalSizePart, basis: Basis): string {
  return `<tr${part.over ? ' data-size-over="true"' : ''}><th scope="row">${escape(part.part)}</th><td>${part.files}</td>${bytesCell(part.bytes, part.state, part.over)}${basisCell(basis)}</tr>`;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The page's main content: its section, from the member and the revision of the derived record the render holds. Version 2.73: where the
 * render holds the atlas member, the page states it in its atlas line, in both forms, and its note says the tier decides the atlas. */
export function sizeCoveragePage(member: LocalSizeMap, revision: string, atlas?: LocalAtlas): string {
  const open = `<section id="size-coverage" data-reading-level="1" data-topics=""><h1>${SIZE_COVERAGE_PAGE.title}</h1>`;
  const atlasState = atlas === undefined ? '' : atlasLine(atlas);
  if (member.state !== 'derived') {
    return `${open}${atlasState}<p class="derived-unknown" data-epistemic="unknown" data-unknown-reason="${UNKNOWN_REASON}"><span class="not-established">Not established.</span> ${escape(`The size and coverage of the tree at revision ${revision} is Unknown at this render: ${member.why}.`)}</p></section>`;
  }
  const rules = member.rules.map((r) => `${r.rule} version ${r.ruleVersion}`).join(', ');
  const note = `<p class="map-note">${escape(`Computed by Syzygy at this render from the tree at revision ${revision}, by rules ${rules}, with no model and nothing fetched. `
    + (member.visibility === 'public' ? 'Each size is the one the clone\'s object store records for the file\'s blob, read from its header; no file body was read. ' : 'No file body was read. ')
    + 'Vendored and generated files, symbolic links and submodules are counted apart and are in no band, so they cannot flatter the coverage. '
    + 'The deep-read band is what the authoring session reports it inspected, and is Inferred; the derived-only band is every other first-party file the screen admits; the withheld band is what the run\'s screen excludes by path. '
    + (atlas === undefined ? 'The tier chooses nothing yet: no session, scout, brief or page depends on it.' : 'The tier chooses nothing but whether atlas pages are published: no session, scout or brief depends on it.')
    + (member.visibility === 'private' ? ' This repository is private, so no size is read or shown: every figure here is a count of files, and the total and the tier are Unknown.' : ''))}</p>`;
  const { tier, floor } = member.tier;
  const tierLine = tier === null
    ? `<p class="size-tier" data-epistemic="unknown" data-unknown-reason="${UNKNOWN_REASON}">Tier: Unknown</p>`
    : `<p class="size-tier" data-epistemic="inferred">Tier: ${floor ? 'at least ' : ''}${escape(tier)}</p>`;
  const bounds = `<p class="size-bounds">Bounds: <code>${escape(member.tierBounds)}</code></p>`;
  // Version 2.101 (syzygy-5dhm.146): each table carries its basis, a note before it and a marker ending every row.
  const ruled = (...ids: readonly string[]): Basis['rules'] => member.rules.filter((r) => ids.includes(r.rule));
  const bandBasis: Basis = { id: 'size-coverage', rules: ruled('first-party-bytes'), revision, population: 'first-party' };
  const partBasis: Basis = { id: 'size-parts', rules: ruled('first-party-bytes', 'size-partition'), revision, population: 'first-party-parts' };
  const coverageHead = `<tr><th scope="col">Band</th><th scope="col">Files</th><th scope="col">Bytes</th><th scope="col">Share</th>${BASIS_HEAD}</tr>`;
  const totalRow = `<tr data-size-band="total"><th scope="row">First-party total</th><td>${member.files}</td>${bytesCell(member.total.bytes, member.total.state)}${shareCell(member.total, member.total)}${basisCell(bandBasis)}</tr>`;
  const coverage = `<h2>Coverage</h2>${basisNote(bandBasis)}<div class="table-scroll"><table class="size-coverage"><thead>${coverageHead}</thead><tbody>${BANDS.map((b) => bandRow(b.name, b.key, member.bands[b.key], member.total, bandBasis)).join('')}${totalRow}</tbody></table></div>`;
  const { vendored, generated, links, submodules } = member.setApart;
  const apart = `<p class="size-set-apart">Set apart, in no band: ${vendored} vendored, ${generated} generated, ${links} symbolic link(s) and ${submodules} submodule(s).</p>`;
  const caption = `${plural(member.parts.length, 'part', 'parts')} listed${member.partsNotListed === 0 ? '' : `; ${plural(member.partsNotListed, 'more part', 'more parts')} not listed`}`;
  const partition = member.parts.length === 0
    ? '<h2>Partition</h2><p>The tree holds no first-party file, so there is no part.</p>'
    : `<h2>Partition</h2>${basisNote(partBasis)}<div class="table-scroll"><table class="size-parts"><caption>${escape(caption)}</caption><thead><tr><th scope="col">Part</th><th scope="col">Files</th><th scope="col">Bytes</th>${BASIS_HEAD}</tr></thead><tbody>${member.parts.map((part) => partRow(part, partBasis)).join('')}</tbody></table></div>`;
  return `${open}${note}${tierLine}${bounds}${atlasState}${coverage}${apart}${partition}</section>`;
}

/** `machine.json`'s `sizeMap` member: the page and the member as the render computed it. */
export const sizeCoverageMachine = (member: LocalSizeMap): unknown => ({ page: SIZE_COVERAGE_PAGE.path, ...member });
