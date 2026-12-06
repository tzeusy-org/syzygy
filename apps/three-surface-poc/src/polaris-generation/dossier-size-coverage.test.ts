import { describe, expect, it } from 'vitest';
import type { LocalDerivedStructure, LocalSalience, LocalSizeMap } from '@syzygy/polaris-generation-core/live';
import { readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

// syzygy-3efd.47 (REQ-polaris-generation-034 version 2.70): the size and coverage reference page and its machine member. Inputs are built
// here; every expected string and figure is a literal written from the requirement's words and scenarios before the renderer ran.

const REV = 'c'.repeat(40);
const PAGE = 'reference/coverage.html';
const BOUNDS = 'whole: B <= 1000000 bytes and U <= 12; partitioned: B <= 8000000 bytes and U <= 60; ranked: B <= 40000000 bytes and U <= 300; atlas: otherwise';
// Version 2.101 (syzygy-5dhm.146): each row ends with its basis marker, linking to its table's basis note.
const BAND = '<td class="row-basis"><a href="#basis-size-coverage">first-party-bytes 1 · ccccccc · first-party files listed</a></td>';
const PART = '<td class="row-basis"><a href="#basis-size-parts">first-party-bytes 1, size-partition 1 · ccccccc · first-party files listed</a></td>';
const UNKNOWN_CELL = '<td data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable">Unknown</td>';

const derived: LocalDerivedStructure = {
  state: 'derived', revision: REV, recordRevision: REV, capturedAt: '2026-11-29T09:30:00.000Z', recordText: '{}\n', sha256: 'd'.repeat(64), currencyPolicy: null, unitsNotListed: 0,
  facts: [{ id: '_tree-root', fact: 'tree-root', rule: 'top-level-unit', ruleVersion: 1, epistemic: 'observed', unknownReason: null, path: '.', count: 1, to: null }],
  tree: { files: 1, rootFiles: 1, unitsListed: 0, unitFiles: 0, unitsNotListed: 0, secretPathsLeftOut: 0, submodules: 0 }, countsMatch: true,
};
// The vendored-code scenario's member, public.
const MEMBER: LocalSizeMap = {
  format: 'polaris-dossier-size-map/1', state: 'derived',
  rules: [{ rule: 'first-party-bytes', ruleVersion: 1 }, { rule: 'size-tier', ruleVersion: 1 }, { rule: 'size-partition', ruleVersion: 1 }],
  label: 'inferred', visibility: 'public', tierBounds: BOUNDS, files: 3,
  setApart: { vendored: 1, generated: 0, links: 0, submodules: 0 },
  total: { bytes: 10050, state: 'complete' },
  bands: { 'deep-read': { files: 1, bytes: 4000, state: 'complete' }, 'derived-only': { files: 1, bytes: 6000, state: 'complete' }, withheld: { files: 1, bytes: 50, state: 'complete' } },
  tier: { tier: 'whole', floor: false, units: 1 },
  partBound: 1000000,
  parts: [{ part: '(root files)', files: 1, bytes: null, state: 'unknown', over: false }, { part: 'src/', files: 2, bytes: 10000, state: 'complete', over: false }],
  partsNotListed: 0,
};
const SALIENCE: LocalSalience = { format: 'polaris-dossier-salience/1', state: 'unknown', why: 'w' };
const site = (sizeMap: LocalSizeMap | undefined, structure: LocalDerivedStructure | null = derived, salience: LocalSalience | null = SALIENCE) => {
  const input = readingInput();
  return renderLocalDossier({ ...input, local: { ...input.local, ...(structure === null ? {} : { derivedStructure: structure }), ...(salience === null ? {} : { salience }), ...(sizeMap === undefined ? {} : { sizeMap }) } }).files;
};

describe('the size and coverage reference page (version 2.70)', () => {
  it('renders the tier, the bounds, the coverage table with shares, the counts set apart and the parts (Scenario: The size and coverage page)', () => {
    const page = site(MEMBER).get(PAGE)!;
    expect(page).toContain('<section id="size-coverage" data-reading-level="1" data-topics=""><h1>Size and coverage</h1>');
    expect(page).toContain(`at revision ${REV}, by rules first-party-bytes version 1, size-tier version 1, size-partition version 1`);
    expect(page).toContain('Each size is the one the clone&#39;s object store records for the file&#39;s blob, read from its header; no file body was read. ');
    expect(page).toContain('The tier chooses nothing yet');
    expect(page).toContain('<p class="size-tier" data-epistemic="inferred">Tier: whole</p>');
    expect(page).toContain(`<p class="size-bounds">Bounds: <code>${BOUNDS.replaceAll('<', '&lt;')}</code></p>`);
    expect(page).toContain(`<h2>Coverage</h2><p class="basis-note" id="basis-size-coverage" data-basis-population="first-party">Basis of each count below: computed by Syzygy by rule first-party-bytes version 1, at revision ${REV}, over every first-party file the pinned tree lists, read from its paths and modes, files the run&#39;s screen withholds included; bytes are each blob&#39;s size as the object store&#39;s header records it, and no body is read.</p>`);
    expect(page).toContain('<tr><th scope="col">Band</th><th scope="col">Files</th><th scope="col">Bytes</th><th scope="col">Share</th><th scope="col">Basis</th></tr>');
    expect(page).toContain(`<tr data-size-band="deep-read"><th scope="row">Deep-read</th><td>1</td><td>4000</td><td>39.8%</td>${BAND}</tr>`);
    expect(page).toContain(`<tr data-size-band="derived-only"><th scope="row">Derived-only</th><td>1</td><td>6000</td><td>59.7%</td>${BAND}</tr>`);
    expect(page).toContain(`<tr data-size-band="withheld"><th scope="row">Withheld</th><td>1</td><td>50</td><td>0.5%</td>${BAND}</tr>`);
    expect(page).toContain(`<tr data-size-band="total"><th scope="row">First-party total</th><td>3</td><td>10050</td><td>100.0%</td>${BAND}</tr>`);
    expect(page).toContain('<p class="size-set-apart">Set apart, in no band: 1 vendored, 0 generated, 0 symbolic link(s) and 0 submodule(s).</p>');
    expect(page).toContain(`<h2>Partition</h2><p class="basis-note" id="basis-size-parts" data-basis-population="first-party-parts">Basis of each count below: computed by Syzygy by rules first-party-bytes version 1, size-partition version 1, at revision ${REV}, over every first-party file the pinned tree lists, read from its paths and modes, files the run&#39;s screen withholds included in the file counts; bytes are each blob&#39;s size as the object store&#39;s header records it, a withheld file&#39;s size left out.</p>`);
    expect(page).toContain('<caption>2 parts listed</caption>');
    expect(page).toContain(`<tr><th scope="row">(root files)</th><td>1</td>${UNKNOWN_CELL}${PART}</tr><tr><th scope="row">src/</th><td>2</td><td>10000</td>${PART}</tr>`);
    expect(page).toContain('Show the evidence view');
    expect(page).not.toContain('<script');
    expect(page).not.toContain('private');
  });

  it('shows a private repository\'s figures as counts of files, with the tier Unknown (Scenario: A private repository reads no size)', () => {
    const none = { bytes: null, state: 'unknown' } as const;
    const member: LocalSizeMap = { ...MEMBER, visibility: 'private', total: none, tier: { tier: null, floor: false, units: 1 },
      bands: { 'deep-read': { files: 1, ...none }, 'derived-only': { files: 1, ...none }, withheld: { files: 1, ...none } },
      parts: [{ part: '(root files)', files: 1, ...none, over: false }, { part: 'src/', files: 2, ...none, over: false }] };
    const page = site(member).get(PAGE)!;
    expect(page).toContain('<p class="size-tier" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable">Tier: Unknown</p>');
    for (const [key, name] of [['deep-read', 'Deep-read'], ['derived-only', 'Derived-only'], ['withheld', 'Withheld']]) {
      expect(page).toContain(`<tr data-size-band="${key}"><th scope="row">${name}</th><td>1</td>${UNKNOWN_CELL}${UNKNOWN_CELL}${BAND}</tr>`);
    }
    expect(page).toContain(`<tr data-size-band="total"><th scope="row">First-party total</th><td>3</td>${UNKNOWN_CELL}${UNKNOWN_CELL}${BAND}</tr>`);
    expect(page).toContain(`<tr><th scope="row">(root files)</th><td>1</td>${UNKNOWN_CELL}${PART}</tr><tr><th scope="row">src/</th><td>2</td>${UNKNOWN_CELL}${PART}</tr>`);
    expect(page).toContain('This repository is private, so no size is read or shown');
    expect(page).toContain(' No file body was read. ');
    expect(page).not.toContain('Each size is the one');
    expect(page).not.toContain('read from its header');
  });

  it('rounds a share half up at an exact tie (1 of 8 is 12.5%; 1 of 16 is 6.25%, shown 6.3%; 1 of 2000 is 0.05%, shown 0.1%)', () => {
    const shareOf = (band: number, total: number): string => {
      const member: LocalSizeMap = { ...MEMBER, total: { bytes: total, state: 'complete' },
        bands: { 'deep-read': { files: 1, bytes: band, state: 'complete' }, 'derived-only': { files: 1, bytes: total - band, state: 'complete' }, withheld: { files: 0, bytes: 0, state: 'complete' } } };
      return /<tr data-size-band="deep-read">.*?<td>([^<]*)<\/td><td class="row-basis">/u.exec(site(member).get(PAGE)!)![1]!;
    };
    expect(shareOf(1, 8)).toBe('12.5%');
    expect(shareOf(1, 16)).toBe('6.3%');
    expect(shareOf(1, 2000)).toBe('0.1%');
    expect(shareOf(1, 2001)).toBe('0.0%');
  });

  it('shows a partial total and band as floors, with no share, and the tier as at least (Scenario: A size the store cannot give is a floor)', () => {
    const member: LocalSizeMap = { ...MEMBER, total: { bytes: 4050, state: 'partial' }, tier: { tier: 'whole', floor: true, units: 1 },
      bands: { 'deep-read': { files: 1, bytes: 4000, state: 'complete' }, 'derived-only': { files: 2, bytes: 3000, state: 'partial' }, withheld: { files: 1, bytes: 50, state: 'complete' } },
      parts: [{ part: 'src/', files: 3, bytes: 7000, state: 'partial', over: false }] };
    const page = site(member).get(PAGE)!;
    expect(page).toContain('<p class="size-tier" data-epistemic="inferred">Tier: at least whole</p>');
    // A complete band over a partial total has no share either: the total is only a floor.
    expect(page).toContain(`<tr data-size-band="deep-read"><th scope="row">Deep-read</th><td>1</td><td>4000</td>${UNKNOWN_CELL}${BAND}</tr>`);
    expect(page).toContain(`<tr data-size-band="derived-only"><th scope="row">Derived-only</th><td>2</td><td>at least 3000</td>${UNKNOWN_CELL}${BAND}</tr>`);
    expect(page).toContain(`<tr data-size-band="total"><th scope="row">First-party total</th><td>3</td><td>at least 4050</td>${UNKNOWN_CELL}${BAND}</tr>`);
    expect(page).toContain(`<tr><th scope="row">src/</th><td>3</td><td>at least 7000</td>${PART}</tr>`);
  });

  it('marks an over part and counts the parts not listed', () => {
    const page = site({ ...MEMBER, parts: [{ part: 'src/', files: 2, bytes: 1100000, state: 'complete', over: true }], partsNotListed: 4 }).get(PAGE)!;
    expect(page).toContain(`<tr data-size-over="true"><th scope="row">src/</th><td>2</td><td>1100000, over the bound</td>${PART}</tr>`);
    expect(page).toContain('<caption>1 part listed; 4 more parts not listed</caption>');
  });

  it('links the page after the salience page and names the member in the machine view', () => {
    const files = site(MEMBER);
    expect(files.get('index.html')).toContain('<li><a href="reference/salience.html">Salience ranking</a></li><li><a href="reference/coverage.html">Size and coverage</a></li>');
    expect(JSON.parse(files.get('machine.json')!)['sizeMap']).toEqual({ page: PAGE, ...MEMBER });
    expect(JSON.parse(files.get('machine.json')!)['pages']).toContain(PAGE);
    expect(site(MEMBER, derived, null).get('index.html')).toContain('<li><a href="sources/index.html">Sources</a></li><li><a href="reference/coverage.html">Size and coverage</a></li>');
  });

  it('states an Unknown member in words, with no tier, band or zero (Scenario: Size and coverage Unknown)', () => {
    const page = site({ format: 'polaris-dossier-size-map/1', state: 'unknown', why: 'the derived structure is unknown at this render' }).get(PAGE)!;
    expect(page).toContain(`<section id="size-coverage" data-reading-level="1" data-topics=""><h1>Size and coverage</h1><p class="derived-unknown" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable"><span class="not-established">Not established.</span> The size and coverage of the tree at revision ${REV} is Unknown at this render: the derived structure is unknown at this render.</p></section>`);
    expect(page).not.toContain('Tier:');
  });

  it('publishes no page, link or member without the member or the derived structure (Scenario: No provider-mode byte changes)', () => {
    for (const files of [site(undefined), site(MEMBER, null)]) {
      expect(files.has(PAGE)).toBe(false);
      expect(files.get('index.html')).not.toContain(PAGE);
      expect(JSON.parse(files.get('machine.json')!)).not.toHaveProperty('sizeMap');
    }
  });
});
