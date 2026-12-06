import type { LocalSalience, LocalSalienceTermState, LocalSalienceUnit } from '@syzygy/polaris-generation-core/live';
import { BASIS_HEAD, basisCell, basisNote, type Basis } from './dossier-basis.js';
import { escapeHtml as escape } from './draft-preview.js';

/** The salience reference page (REQ-polaris-generation-034 version 2.80, syzygy-5dhm.77): every top-level unit of the derived structure
 * ranked by rule `salience-rank` version 1, with the formula's words, each term's state, and each row's inputs and score, so a reader can
 * recompute every score. Every row is Inferred and carries its label and evidence in the DOM text; a value whose term is Unknown is shown
 * as Unknown, never as zero. Pure; no script. */

export const SALIENCE_PAGE = { path: 'reference/salience.html', title: 'Salience ranking' } as const;

/** The page's legend: the same view switch as a map page's, so a sighted reader can open the evidence view. */
export const SALIENCE_LEGEND = '<aside class="reading-legend" aria-label="How to read this page"><p class="view-switch"><a href="#evidence-view">Show the evidence view</a> · <a href="#content">Back to the reading view</a></p><span id="evidence-view"></span><ul>'
  + '<li><span class="derived-mark">Derived by Syzygy</span> marks a row Syzygy computed by the formula above the table; the evidence view shows its label, Inferred, and the sum that gives its score.</li>'
  + '<li><span class="not-established">Not established.</span> introduces an Unknown statement, whose reason follows in words.</li>'
  + '</ul></aside>';

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const bits = (n: number): number => (n <= 0 ? 0 : n.toString(2).length);

/** Each term's words, its column heading, and what its state says when it is not complete. */
const TERMS: readonly { readonly key: 'inbound' | 'files' | 'tests'; readonly count: string; readonly heading: string; readonly what: string; readonly partial: string; readonly unknown: string }[] = [
  { key: 'inbound', count: 'inbound count', heading: 'Units importing it', what: 'inbound: how many other top-level units hold a file whose import statement, as the check record\'s import facts resolve it, names a package under the unit, an import between two packages under one unit counting nowhere',
    partial: 'The import rules read TypeScript files alone, and may leave a file unscanned, a statement undecided or a fact unlisted, so each inbound count is a floor: a unit counted at least 0 may still be imported.',
    unknown: 'The rendered revision\'s check record holds no usable import facts, or the import rules scanned no file, so no inbound count is established and the term adds nothing to any score.' },
  { key: 'files', count: 'file count', heading: 'Files', what: 'files: the file count rule top-level-unit gives the unit',
    partial: 'Some units\' file counts are Unknown at this render; such a count adds nothing to its score.',
    unknown: 'No unit\'s file count is established at this render, so the term adds nothing to any score.' },
  { key: 'tests', count: 'test-name count', heading: 'Test names', what: 'tests: how many test names the test-name recognizers read in files under the unit, listed or not, a test no recognizer reads being counted nowhere',
    partial: 'Some candidate test files were not read, or some test names were not counted, so each test-name count is a floor.',
    unknown: 'The test names are Unknown at this render, so no test-name count is established and the term adds nothing to any score.' },
];

/** The RFC2-24 reason an Unknown statement gives for a term in that state: its input not established, or its coverage partial. */
const reasonOf = (state: LocalSalienceTermState): string => (state === 'unknown' ? 'source-uncaptured-or-unreachable' : 'mapping-coverage-absent');

/** One value's cell: Unknown where null, with its term's reason (R-SALIENCE-1 F6); `at least` where its term's counts are floors
 * (R-SALIENCE-1 F3); otherwise the count. A partial files term holds exact counts beside null ones, so it writes no floor. */
function cell(value: number | null, state: LocalSalienceTermState, floors: boolean): string {
  if (value === null) return `<td data-epistemic="unknown" data-unknown-reason="${reasonOf(state)}">Unknown</td>`;
  return floors && state === 'partial' ? `<td data-salience-floor="true">at least ${value}</td>` : `<td>${value}</td>`;
}

function row(unit: LocalSalienceUnit, member: Extract<LocalSalience, { state: 'derived' }>, revision: string, basis: Basis): string {
  const w = member.weights;
  // Only the established terms are summed; each Unknown one is named as adding nothing, never written as a zero.
  const parts = [
    unit.inbound === null ? null : { form: `${w.inbound} × ${unit.inbound}`, value: w.inbound * unit.inbound },
    unit.files === null ? null : { form: `${w.files} × bits(${unit.files})`, value: w.files * bits(unit.files) },
    unit.tests === null ? null : { form: `${w.tests} × bits(${unit.tests})`, value: w.tests * bits(unit.tests) },
  ];
  const known = parts.filter((part): part is { form: string; value: number } => part !== null);
  const missing = TERMS.filter((_, i) => parts[i] === null).map(t => t.count);
  const sum = (known.length === 0 ? `no term is established, so the score is ${unit.score}`
    : `${known.map(k => k.form).join(' + ')} = ${known.length === 1 ? '' : `${known.map(k => k.value).join(' + ')} = `}${unit.score}`)
    + (missing.length === 0 || known.length === 0 ? '' : `; the ${missing.join(' and the ')} ${missing.length === 1 ? 'is' : 'are'} Unknown and add${missing.length === 1 ? 's' : ''} nothing`);
  return `<tr data-salience-unit="${escape(unit.unit)}" data-salience-rank="${unit.rank}" data-epistemic="inferred"><td>${unit.rank}</td>`
    + `<th scope="row">${escape(`${unit.unit}/`)} <span class="derived-mark">Derived by Syzygy</span><span class="visually-hidden ev"> ${escape(`Evidence: label Inferred; computed by Syzygy by rule ${member.rule.rule} version ${member.rule.ruleVersion} at revision ${revision}: ${sum}.`)}</span></th>`
    + `<td>${unit.score}</td>${cell(unit.inbound, member.terms.inbound.state, true)}${cell(unit.files, member.terms.files.state, false)}${cell(unit.tests, member.terms.tests.state, true)}${basisCell(basis)}</tr>`;
}

function termNote(state: LocalSalienceTermState, term: (typeof TERMS)[number]): string {
  if (state === 'complete') return '';
  return `<p class="salience-term" data-salience-term="${term.key}" data-salience-term-state="${state}" data-epistemic="unknown" data-unknown-reason="${reasonOf(state)}"><span class="not-established">Not established.</span> ${escape(state === 'unknown' ? term.unknown : term.partial)}</p>`;
}

/** The page's main content: its section, from the member and the revision of the derived record the render holds. */
export function saliencePage(member: LocalSalience, revision: string): string {
  const open = `<section id="salience" data-reading-level="1" data-topics=""><h1>${SALIENCE_PAGE.title}</h1>`;
  if (member.state !== 'derived') {
    return `${open}<p class="derived-unknown" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable"><span class="not-established">Not established.</span> ${escape(`How the top-level units at revision ${revision} rank is Unknown at this render: the derived structure is not established.`)}</p></section>`;
  }
  const note = `<p class="map-note">${escape(`Computed by Syzygy at this render from the tree at revision ${revision} alone, by rule ${member.rule.rule} version ${member.rule.ruleVersion}, with no model and nothing fetched. `
    + `Each top-level unit, by rule ${member.unitRule.rule} version ${member.unitRule.ruleVersion}, is scored over three signals: ${TERMS.map(t => t.what).join('; ')}. `
    + 'A rank says where this formula puts a unit, never that a unit matters or does not; files at the repository root belong to no unit and have no row. The ranking is Inferred.')}</p>`;
  const formula = `<p class="salience-formula">Formula: <code>${escape(member.formula)}</code>; ${escape(member.tieBreak)}.</p>`;
  const terms = TERMS.map(t => termNote(member.terms[t.key].state, t)).join('');
  // Version 2.101 (syzygy-5dhm.146): the table carries its basis, a note before it and a marker ending every row.
  const basis: Basis = { id: 'salience', rules: [member.rule, member.unitRule], revision, population: 'salience' };
  const head = `<tr><th scope="col">Rank</th><th scope="col">Unit</th><th scope="col">Score</th>${TERMS.map(t => `<th scope="col">${escape(t.heading)}</th>`).join('')}${BASIS_HEAD}</tr>`;
  const table = member.units.length === 0
    ? '<p>The derived structure names no top-level unit, so nothing is ranked.</p>'
    : `${basisNote(basis)}<div class="table-scroll"><table class="salience-units"><caption>${escape(`Top-level units by score: ${counted(member.units.length, 'unit', 'units')} ranked`)}${member.unitsNotListed === 0 ? '' : escape(`; ${counted(member.unitsNotListed, 'more unit', 'more units')} the derived structure counts and does not list, and so not ranked`)}</caption><thead>${head}</thead><tbody>${member.units.map(u => row(u, member, revision, basis)).join('')}</tbody></table></div>`;
  return `${open}${note}${formula}${terms}<h2>Ranking</h2>${table}</section>`;
}

/** `machine.json`'s `salience` member: the page and the member as the render computed it. */
export const salienceMachine = (member: LocalSalience): unknown => ({ page: SALIENCE_PAGE.path, ...member });
