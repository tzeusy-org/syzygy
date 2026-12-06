import { describe, expect, it } from 'vitest';
import type { LocalDerivedStructure, LocalSalience } from '@syzygy/polaris-generation-core/live';
import { readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

// syzygy-5dhm.77 (REQ-polaris-generation-034 version 2.80): the salience reference page and its machine member. Inputs are built here;
// every expected string and count is a literal written from the requirement's words before the renderer ran.

const REV = 'c'.repeat(40);
// Version 2.101 (syzygy-5dhm.146): each row ends with its basis marker, linking to the table's basis note.
const BASIS = '<td class="row-basis"><a href="#basis-salience">salience-rank 1, top-level-unit 1 · ccccccc · files listed; tests and imports read</a></td>';
const PAGE = 'reference/salience.html';
const FORMULA = 'score = 4 × inbound + 1 × bits(files) + 2 × bits(tests), where bits(n) is the number of binary digits of n and bits(0) is 0; a term that is Unknown adds nothing';

const derived: LocalDerivedStructure = {
  state: 'derived', revision: REV, recordRevision: REV, capturedAt: '2026-11-29T09:30:00.000Z', recordText: '{}\n', sha256: 'd'.repeat(64), currencyPolicy: null, unitsNotListed: 0,
  facts: [{ id: '_tree-root', fact: 'tree-root', rule: 'top-level-unit', ruleVersion: 1, epistemic: 'observed', unknownReason: null, path: '.', count: 1, to: null }],
  tree: { files: 1, rootFiles: 1, unitsListed: 0, unitFiles: 0, unitsNotListed: 0, secretPathsLeftOut: 0, submodules: 0 }, countsMatch: true,
};
const MEMBER: LocalSalience = {
  format: 'polaris-dossier-salience/1', state: 'derived', rule: { rule: 'salience-rank', ruleVersion: 1 }, unitRule: { rule: 'top-level-unit', ruleVersion: 1 },
  label: 'inferred', formula: FORMULA, tieBreak: 'ties go to the higher inbound count, then the larger file count, then the unit name in code-unit order',
  weights: { inbound: 4, files: 1, tests: 2 },
  terms: { inbound: { state: 'partial', importFactsSha256: 'e'.repeat(64) }, files: { state: 'complete' }, tests: { state: 'unknown' } },
  units: [
    { rank: 1, unit: 'core', score: 14, inbound: 2, files: 40, tests: null },
    { rank: 2, unit: 'a<b', score: 5, inbound: 0, files: 20, tests: null },
  ],
  unitsNotListed: 3,
};
const site = (salience: LocalSalience | undefined, structure: LocalDerivedStructure | null = derived) => {
  const input = readingInput();
  return renderLocalDossier({ ...input, local: { ...input.local, ...(structure === null ? {} : { derivedStructure: structure }), ...(salience === undefined ? {} : { salience }) } }).files;
};

describe('the salience reference page (version 2.80)', () => {
  it('renders the formula, each term not complete, and one row per unit with its sum as evidence', () => {
    const page = site(MEMBER).get(PAGE)!;
    expect(page).toContain('<section id="salience" data-reading-level="1" data-topics=""><h1>Salience ranking</h1>');
    expect(page).toContain(`<p class="salience-formula">Formula: <code>${FORMULA}</code>; ties go to the higher inbound count, then the larger file count, then the unit name in code-unit order.</p>`);
    expect(page).toContain('A rank says where this formula puts a unit, never that a unit matters or does not');
    expect(page).toContain('with no model and nothing fetched');
    expect(page).toContain('<p class="salience-term" data-salience-term="inbound" data-salience-term-state="partial" data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> The import rules read TypeScript files alone, and may leave a file unscanned, a statement undecided or a fact unlisted, so each inbound count is a floor: a unit counted at least 0 may still be imported.</p>');
    expect(page).toContain('<p class="salience-term" data-salience-term="tests" data-salience-term-state="unknown" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable"><span class="not-established">Not established.</span> The test names are Unknown at this render, so no test-name count is established and the term adds nothing to any score.</p>');
    expect(page).not.toContain('data-salience-term="files"');
    expect(page).toContain('<p class="basis-note" id="basis-salience" data-basis-population="salience">Basis of each count below: computed by Syzygy by rules salience-rank version 1, top-level-unit version 1, '
      + `at revision ${REV}, over file counts over every file the pinned tree lists, files the run&#39;s screen withholds included; test-name and inbound counts over only the files the run&#39;s screen admits and the rules read.</p>`);
    expect(page).toContain('<caption>Top-level units by score: 2 units ranked; 3 more units the derived structure counts and does not list, and so not ranked</caption>');
    expect(page).toContain('<tr><th scope="col">Rank</th><th scope="col">Unit</th><th scope="col">Score</th><th scope="col">Units importing it</th><th scope="col">Files</th><th scope="col">Test names</th><th scope="col">Basis</th></tr>');
    expect(page).toContain('<tr data-salience-unit="core" data-salience-rank="1" data-epistemic="inferred"><td>1</td><th scope="row">core/ <span class="derived-mark">Derived by Syzygy</span>'
      + `<span class="visually-hidden ev"> Evidence: label Inferred; computed by Syzygy by rule salience-rank version 1 at revision ${REV}: 4 × 2 + 1 × bits(40) = 8 + 6 = 14; the test-name count is Unknown and adds nothing.</span></th>`
      + '<td>14</td><td data-salience-floor="true">at least 2</td><td>40</td><td data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable">Unknown</td>' + BASIS + '</tr>');
    expect(page).toContain('<th scope="row">a&lt;b/ ');
    expect(page).not.toContain('a<b');
    expect(page.indexOf('data-salience-rank="1"')).toBeLessThan(page.indexOf('data-salience-rank="2"'));
    expect(page).toContain('Show the evidence view');
    expect(page).not.toContain('<script');
  });

  it('links the page from the persistent navigation and names the member in the machine view', () => {
    const files = site(MEMBER);
    expect(files.get('index.html')).toContain(`<li><a href="sources/index.html">Sources</a></li><li><a href="${PAGE}">Salience ranking</a></li>`);
    const machine = JSON.parse(files.get('machine.json')!) as Record<string, unknown>;
    expect(machine['salience']).toEqual({ page: PAGE, ...MEMBER });
  });

  it('writes a partial files term\'s counts exactly and a complete term\'s counts without a floor', () => {
    const member: LocalSalience = { ...MEMBER, terms: { inbound: { state: 'complete', importFactsSha256: 'e'.repeat(64) }, files: { state: 'partial' }, tests: { state: 'partial' } },
      units: [{ rank: 1, unit: 'core', score: 12, inbound: 2, files: null, tests: 3 }] };
    const page = site(member).get(PAGE)!;
    expect(page).toContain('<td>12</td><td>2</td><td data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent">Unknown</td><td data-salience-floor="true">at least 3</td>' + BASIS + '</tr>');
    expect(page).toContain('4 × 2 + 2 × bits(3) = 8 + 4 = 12; the file count is Unknown and adds nothing.');
    expect(page).toContain('an import between two packages under one unit counting nowhere');
  });

  it('states an empty ranking, and an Unknown member, in words', () => {
    const empty = site({ ...MEMBER, units: [], unitsNotListed: 0, terms: { inbound: { state: 'complete', importFactsSha256: 'e'.repeat(64) }, files: { state: 'complete' }, tests: { state: 'complete' } } }).get(PAGE)!;
    expect(empty).toContain('<p>The derived structure names no top-level unit, so nothing is ranked.</p>');
    expect(empty).not.toContain('class="salience-term"');
    const unknown = site({ format: 'polaris-dossier-salience/1', state: 'unknown', why: 'w' }).get(PAGE)!;
    expect(unknown).toContain(`<section id="salience" data-reading-level="1" data-topics=""><h1>Salience ranking</h1><p class="derived-unknown" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable"><span class="not-established">Not established.</span> How the top-level units at revision ${REV} rank is Unknown at this render: the derived structure is not established.</p></section>`);
  });

  it('publishes no page, link or member without the member or the derived structure', () => {
    for (const files of [site(undefined), site(MEMBER, null)]) {
      expect(files.has(PAGE)).toBe(false);
      expect(files.get('index.html')).not.toContain(PAGE);
      expect(JSON.parse(files.get('machine.json')!)).not.toHaveProperty('salience');
    }
    // Without the member, the files are those a render without the derived structure's new member gives (R-SALIENCE-1 F8).
    const plain = renderLocalDossier({ ...readingInput(), local: { ...readingInput().local, derivedStructure: derived } }).files;
    expect([...site(undefined).keys()].sort()).toEqual([...plain.keys()].sort());
    for (const [path, bytes] of plain) expect(site(undefined).get(path), path).toBe(bytes);
  });
});
