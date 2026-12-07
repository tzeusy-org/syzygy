import { testNamesPrimaryReason, type LocalTestName, type LocalTestNames, type LocalTestNamesFile, type TestNamesPrimaryReason } from '@syzygy/polaris-generation-core/live';
import { BASIS_HEAD, basisAnchor, basisCell, basisNote, type Basis } from './dossier-basis.js';
import { escapeHtml as escape } from './draft-preview.js';

/** The test-names reference page (REQ-polaris-generation-034): names grouped by directory, with their file, line and evidence.
 * The appendix holds the rules, counts and files whose names are Unknown. */

export const TEST_NAMES_PAGE = { path: 'reference/test-names.html', title: 'Test names' } as const;

/** The four recognizers in the member's order, each with the column heading the per-unit table gives it. */
export const TEST_NAME_RULES: readonly { readonly rule: string; readonly heading: string }[] = [
  { rule: 'pytest-test-name', heading: 'pytest' },
  { rule: 'js-test-call', heading: 'JavaScript and TypeScript' },
  { rule: 'go-test-function', heading: 'Go' },
  { rule: 'junit-test-method', heading: 'JUnit' },
];

/** The view switch stays outside the collapsed appendix so its fragment target is always reachable. */
export const TEST_NAMES_LEGEND = '<aside class="reading-legend" aria-label="Test names views"><p class="view-switch"><a href="#evidence-view">Show the evidence view</a> · <a href="#content">Back to the reading view</a></p><span id="evidence-view"></span></aside>';

const MARK_LEGEND = '<ul>'
  + '<li><span class="derived-mark">Derived by Syzygy</span> marks a name Syzygy read from a test file; the evidence view shows its label, Inferred, and the file and line it comes from.</li>'
  + '<li><span class="not-established">Not established.</span> introduces an Unknown statement, whose reason follows in words.</li>'
  + '</ul>';

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const unitWords = (unit: string | null): string => (unit === null ? 'Repository root' : `${unit}/`);

const UNKNOWN_REASON_ACTIONS = {
  'mapping-coverage-absent': 'Resolve the file or coverage limit before checking test names again.',
  'unconsented-source-or-provider': 'Use a run with the required source-class consent on record.',
  'excluded-content': 'Accept the exclusion or use other admitted, screened evidence.',
  'source-uncaptured-or-unreachable': 'Restore access to the pinned object before checking test names again.',
} satisfies Readonly<Record<TestNamesPrimaryReason, string>>;

function unknownReasonCounts(member: Extract<LocalTestNames, { state: 'derived' }>, total: number): string {
  if (total === 0) return '';
  const counts = new Map<TestNamesPrimaryReason, { files: number; filesNotListed: number }>();
  const add = (reason: TestNamesPrimaryReason, files: number, filesNotListed: number): void => {
    const known = counts.get(reason) ?? { files: 0, filesNotListed: 0 };
    known.files += files;
    known.filesNotListed += filesNotListed;
    counts.set(reason, known);
  };
  for (const recognizer of member.recognizers) {
    if (recognizer.unknownByReason !== undefined) {
      for (const row of recognizer.unknownByReason) add(row.reason, row.files, row.filesNotListed);
    } else {
      // Older render inputs can account for their listed rows. They carry no reason for an omitted identity.
      for (const file of recognizer.files) {
        if (file.epistemic === 'unknown') add(testNamesPrimaryReason(file.unknownReason), 1, 0);
      }
    }
  }
  let remaining = total;
  const rows: string[] = [];
  for (const [reason, action] of Object.entries(UNKNOWN_REASON_ACTIONS)) {
    const count = counts.get(reason as TestNamesPrimaryReason);
    if (count === undefined) continue;
    remaining -= count.files;
    const detail = `${counted(count.files, 'file', 'files')}${count.filesNotListed === 0 ? '' : `, ${count.filesNotListed} not listed`}.`;
    rows.push(`<li data-test-name-unknown-reason="${escape(reason)}"><code>${escape(reason)}</code> — ${escape(detail)} ${escape(action)}</li>`);
  }
  if (remaining > 0) rows.push(`<li>The reasons for ${escape(counted(remaining, 'unlisted file', 'unlisted files'))} were not recorded in this member.</li>`);
  return `<ul class="test-names-unknown-counts">${rows.join('')}</ul>`;
}

function nameEntry(name: LocalTestName, revision: string): string {
  const what = name.kind === 'suite' ? 'Suite' : 'Test';
  return `<li id="test-name-${escape(name.id)}" data-test-name-id="${escape(name.id)}" data-epistemic="inferred" data-test-name-kind="${name.kind}" data-test-name-rule="${escape(name.rule)}" data-test-name-rule-version="${name.ruleVersion}" data-test-name-path="${escape(name.path)}" data-test-name-line="${name.line}">`
    + `${escape(`${what} ${name.name}, in ${name.path} at line ${name.line}.`)} <span class="derived-mark">Derived by Syzygy</span><span class="visually-hidden ev"> ${escape(`Evidence: label Inferred; declared in ${name.path}, line ${name.line}; read by Syzygy by rule ${name.rule} version ${name.ruleVersion} at revision ${revision}. A declared name, never a claim that the test runs or passes.`)}</span></li>`;
}

/** The page's main content: its section, from the member and the revision of the derived record the render holds. */
export function testNamesPage(member: LocalTestNames, revision: string): string {
  const open = `<section id="test-names" data-reading-level="1" data-topics=""><h1>${TEST_NAMES_PAGE.title}</h1>`;
  if (member.state !== 'derived') {
    return `${open}<p class="derived-unknown" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable"><span class="not-established">Not established.</span> ${escape(`Test names at revision ${revision} are Unknown because the file list was unavailable.`)}</p></section>`;
  }
  const ruleVersions = member.recognizers.map(r => `${r.rule} version ${r.ruleVersion}`).join(', ');
  const note = `<p class="map-note">${escape(`Syzygy read admitted files at revision ${revision} under screening policy ${member.screeningPolicy.policyId} ${member.screeningPolicy.policyVersion}. It applied ${ruleVersions}. `
    + 'The rules read declarations and skip comments and strings outside the declaration. Test execution and results take separate evidence. '
    + `The grouping uses rule ${member.unitRule.rule} version ${member.unitRule.ruleVersion}.`)}</p>`;
  const clauses = [
    ...member.recognizers.map(r => `${r.rule}: ${counted(r.candidates, 'candidate file', 'candidate files')}; ${r.inferred} read for names, ${r.unknown} Unknown with no names taken; ${r.secretPathsLeftOut} left out and not named, because a secret detector matches their path; ${r.setApart} set apart as vendored or generated paths; ${counted(r.valuesLeftOut, 'name', 'names')} left out by the value checks; ${counted(r.names, 'name', 'names')}.`),
    ...member.recognizers.filter(r => r.filesNotListed !== 0).map(r => `${counted(r.filesNotListed, 'file', 'files')} of ${r.rule} counted and not listed.`),
  ];
  const coverage = `<p class="map-coverage" data-epistemic="inferred">${escape(clauses.join(' '))}</p>`;

  // Version 2.101 (syzygy-5dhm.146): the table carries its basis, a note before it and a marker ending every row.
  const basis: Basis = { id: 'test-names-units', rules: [...member.recognizers.map(r => ({ rule: r.rule, ruleVersion: r.ruleVersion })), member.unitRule], revision, population: 'read', name: `test-name rules, ${member.unitRule.rule} ${member.unitRule.ruleVersion}` };
  const head = `<tr><th scope="col">Unit</th><th scope="col">Files read</th>${TEST_NAME_RULES.map(r => `<th scope="col">${escape(r.heading)}</th>`).join('')}<th scope="col">All names</th>${BASIS_HEAD}</tr>`;
  const rows = member.units.map(u => `<tr data-test-names-unit="${escape(u.unit ?? '.')}" data-epistemic="inferred"><th scope="row">${escape(unitWords(u.unit))}</th><td>${u.files}</td>${TEST_NAME_RULES.map(r => `<td>${u.byRule[r.rule] ?? 0}</td>`).join('')}<td>${u.names}</td>${basisCell(basis)}</tr>`).join('');
  const table = member.units.length === 0
    ? '<p>No test file was read for names, so no unit has a row.</p>'
    : `${basisNote(basis, false)}<div class="table-scroll"><table class="test-names-units"><caption>${escape(`Test names per unit, as counts of names each rule read: ${counted(member.units.length, 'unit', 'units')} with a test file read`)}${member.unitsNotListed === 0 ? '' : escape(`; ${counted(member.unitsNotListed, 'more unit', 'more units')} counted and not listed`)}</caption><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;

  // Version 2.38: the table counts only files read for names, so the Unknown files are named beside it as missing from every row,
  // never as zero names.
  const unknownTotal = member.recognizers.reduce((sum, r) => sum + r.unknown, 0);
  const floor = unknownTotal === 0 ? ''
    : `<p class="test-names-floor" data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> ${escape(`What ${counted(unknownTotal, 'candidate file whose names are Unknown declares', 'candidate files whose names are Unknown declare')} is counted in no row, so each count is of the files read and never a total: a unit with no row may hold tests.`)}</p>`;
  const byUnit = new Map<string | null, LocalTestName[]>();
  for (const name of member.names) {
    const names = byUnit.get(name.unit);
    if (names === undefined) byUnit.set(name.unit, [name]);
    else names.push(name);
  }
  const units = [...byUnit.keys()].sort((a, b) => (a === null ? -1 : b === null ? 1 : a < b ? -1 : a > b ? 1 : 0));
  const lists = units.map(unit => `<h2>${escape(unitWords(unit))}</h2><ul class="test-names">${byUnit.get(unit)!.map(name => nameEntry(name, revision)).join('')}</ul>`).join('');
  const incomplete = unknownTotal === 0 ? '' : ' and some matching files could not be checked';
  const reading = lists === ''
    ? `<p class="test-names-empty">No test names were found in readable Python, JavaScript, TypeScript, Go or Java test files${incomplete}.</p>`
    : `${lists}${unknownTotal === 0 ? '' : '<p>Some matching files could not be checked for test names.</p>'}`;
  const notListed = member.namesNotListed === 0 ? '' : `<p>${escape(`${counted(member.namesNotListed, 'more name is', 'more names are')} counted in the table and not listed.`)}</p>`;

  const unknownFiles = member.recognizers.flatMap(r => r.files.filter(file => file.epistemic === 'unknown'));
  const word = (file: LocalTestNamesFile): string => `${file.unknownReason ?? ''}${file.parseFault === null ? '' : `, ${file.parseFault}`}`;
  const unknownItems = unknownFiles.map(file => `<li data-epistemic="unknown" data-unknown-reason="${testNamesPrimaryReason(file.unknownReason)}" data-test-names-path="${escape(file.path)}" data-test-names-file-reason="${escape(word(file))}"><span class="not-established">Not established.</span> ${escape(`${file.path}: which names it declares is Unknown (${word(file)}).`)}</li>`).join('');
  const noUnknownRows = unknownTotal > 0 ? 'No Unknown file rows are listed here.'
    : member.recognizers.every(r => r.candidates === 0) ? 'No candidate file.' : 'Every candidate file not left out or set apart was read for names.';
  const unknown = `<h2>Files whose names are Unknown</h2>${unknownReasonCounts(member, unknownTotal)}<ul class="test-names-unknown">${unknownItems || `<li>${noUnknownRows}</li>`}</ul>`;

  return `${open}${reading}<details class="details test-names-appendix"${member.units.length === 0 ? '' : ` id="${basisAnchor(basis)}"`}><summary>Appendix and search coverage</summary>${note}${MARK_LEGEND}${coverage}<h2>Per unit</h2>${table}${floor}${notListed}${unknown}</details></section>`;
}

/** `machine.json`'s `testNames` member: the page and the member as the render derived it. */
export const testNamesMachine = (member: LocalTestNames): unknown => ({ page: TEST_NAMES_PAGE.path, ...member });
