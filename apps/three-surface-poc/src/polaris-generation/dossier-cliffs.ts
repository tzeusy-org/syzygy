import type {
  LocalAssertionRow, LocalFailureStringRow, LocalInvariantsAndFailures, LocalInvariantsAndFailuresFile,
  LocalLimitRow, LocalLimitsAndDefaults, LocalLimitsFile,
} from '@syzygy/polaris-generation-core/live';
import { BASIS_HEAD, basisCell, basisNote, type Basis } from './dossier-basis.js';
import { escapeHtml as escape } from './draft-preview.js';

/** The cliffs reference page (REQ-polaris-generation-034 version 2.62, syzygy-5dhm.116, pursuit move R23 slice 1): every named limit
 * constant and every configuration entry recognizer `limit-default` v1 read in the admitted files of the pinned tree, a table of them per
 * unit, and each listed row with its value as written, its type and its quoted line. A row says what a file sets, never that a limit is
 * reached, enforced or right; nothing is evaluated. A row whose value no form takes is Unknown, and so is a file not read. Every row
 * carries its label and evidence in the DOM text. No value or quote is a link. Pure; no script. */

export const CLIFFS_PAGE = { path: 'reference/cliffs.html', title: 'Cliffs' } as const;

/** The page's legend: the same view switch as a map page's, so a sighted reader can open the evidence view. */
export const CLIFFS_LEGEND = '<aside class="reading-legend" aria-label="How to read this page"><p class="view-switch"><a href="#evidence-view">Show the evidence view</a> · <a href="#content">Back to the reading view</a></p><span id="evidence-view"></span><ul>'
  + '<li><span class="derived-mark">Derived by Syzygy</span> marks a limit or default Syzygy read in a file; the evidence view shows its label, Observed, and the file, line and blob it comes from.</li>'
  + '<li><span class="not-established">Not established.</span> introduces an Unknown statement, whose reason follows in words.</li>'
  + '</ul></aside>';

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const unitWords = (unit: string | null): string => (unit === null ? 'Repository root' : `${unit}/`);

/** RFC2-24's reason for each file `unknownReason`, as the rough-edges page gives it; a reason this version does not name refuses the page. */
const FILE_REASON: Readonly<Record<string, string>> = {
  'denied-path': 'excluded-content', 'unknown-extraction-class': 'excluded-content', 'not-utf8-text': 'excluded-content', 'secret-detector-match': 'excluded-content',
  'active-content': 'excluded-content', 'redacted-body': 'excluded-content', 'class-not-consented': 'unconsented-source-or-provider',
  'object-read-refused': 'source-uncaptured-or-unreachable', 'path-not-citable': 'mapping-coverage-absent', 'symbolic-link': 'mapping-coverage-absent',
  'over-read-limit': 'mapping-coverage-absent', 'too-large': 'mapping-coverage-absent', unparsed: 'mapping-coverage-absent',
};
function fileReasonOf(file: LocalLimitsFile): string {
  const key = file.unknownReason ?? '';
  if (!Object.hasOwn(FILE_REASON, key)) throw new Error('cliffs: a file reason this version does not name');
  return FILE_REASON[key]!;
}

/** Syzygy's words for what a row is: a constant by its kind, or a configuration entry. */
const KIND_WORDS: Readonly<Record<string, string>> = { timeout: 'a timeout constant', threshold: 'a threshold constant', limit: 'a limit constant', max: 'a maximum constant', default: 'a default constant', entry: 'a configuration entry' };
function kindWords(row: LocalLimitRow): string {
  if (!Object.hasOwn(KIND_WORDS, row.kind)) throw new Error('cliffs: a kind this version does not name');
  return KIND_WORDS[row.kind]!;
}

function rowEntry(row: LocalLimitRow, revision: string): string {
  const attrs = `data-limit-id="${escape(row.id)}" data-epistemic="${row.epistemic}" data-limit-kind="${escape(row.kind)}" data-limit-path="${escape(row.path)}" data-limit-line="${row.line}"`;
  const where = `${row.name}, ${kindWords(row)}, in ${row.path} at line ${row.line}:`;
  if (row.epistemic === 'unknown' || row.value === null || row.valueType === null) {
    if (row.unknownReason !== 'value-not-literal') throw new Error('cliffs: a row reason this version does not name');
    return `<li ${attrs} data-unknown-reason="mapping-coverage-absent">${escape(where)} <q>${escape(row.quote)}</q> <span class="not-established">Not established.</span> `
      + `${escape(`What ${row.name} is set to is Unknown: no value form of rule limit-default version 1 reads what this line writes, and Syzygy evaluates nothing.`)}</li>`;
  }
  return `<li ${attrs} data-limit-value-type="${escape(row.valueType)}">${escape(`${where} set to ${row.value} (${row.valueType}).`)} <q>${escape(row.quote)}</q> <span class="derived-mark">Derived by Syzygy</span>`
    + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; line ${row.line} of ${row.path}, blob ${row.blob}, quoted exactly but for its leading and trailing spaces and tabs; the value as written, not evaluated; read by Syzygy by rule limit-default version 1 at revision ${revision}.`)}</span></li>`;
}

/** Listed rows grouped by unit, the root first and then the directories in code-unit order. */
function byUnit(rows: readonly LocalLimitRow[], revision: string): string {
  const groups = new Map<string | null, LocalLimitRow[]>();
  for (const row of rows) groups.set(row.unit, [...(groups.get(row.unit) ?? []), row]);
  const units = [...groups.keys()].sort((a, b) => (a === null ? -1 : b === null ? 1 : a < b ? -1 : a > b ? 1 : 0));
  return units.map(unit => `<h3 style="overflow-wrap:anywhere">${escape(unitWords(unit))}</h3><ul class="cliffs" style="overflow-wrap:anywhere">${groups.get(unit)!.map(row => rowEntry(row, revision)).join('')}</ul>`).join('');
}

/** The page's main content: its section, from the member and the revision of the derived record the render holds. When `envelope`
 * (syzygy-5dhm.117, R23 S2) is absent, returns the exact cliffs section of version 2.62 unchanged. */
export function cliffsPage(member: LocalLimitsAndDefaults, revision: string, envelope?: LocalInvariantsAndFailures): string {
  const open = `<section id="cliffs" data-reading-level="1" data-topics=""><h1>${CLIFFS_PAGE.title}</h1>`;
  const envelopeHtml = envelope === undefined ? '' : invariantsAndFailuresSection(envelope, revision);
  if (member.state !== 'derived') {
    return `${open}<p class="derived-unknown" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable"><span class="not-established">Not established.</span> ${escape(`Which limits and defaults the files at revision ${revision} set is Unknown at this render: the pinned tree could not be listed.`)}</p>${envelopeHtml}</section>`;
  }
  const r = member.recognizer;
  const note = `<p class="map-note">${escape(`Computed by Syzygy at this render from the Python, JavaScript, TypeScript, Go, Java, C and C++ source files and the ini-form and yaml-form configuration files of the tree at revision ${revision} that the bound screening policy ${member.screeningPolicy.policyId} ${member.screeningPolicy.policyVersion} admits, read by rule ${r.rule} version ${r.ruleVersion}. `
    + 'A constant is a definition whose upper-case name has a word starting MAX, LIMIT, THRESHOLD or TIMEOUT, or that starts DEFAULT_ after any leading underscores, read from its one line in code only, wherever it stands (a keyword argument in a call and a macro a preprocessor condition disables among them): never in a comment or a string. A configuration entry is a key the file sets; an ini value continued on an indented line is Unknown, and commented-out entries, sequence items and what lies under them are not read. '
    + 'Each value is shown as written and never evaluated, and each line is quoted from the file. A row says what a file sets, never that a limit is reached, enforced or right; a value the rule cannot read whole is Unknown. '
    + 'JSON, TOML and environment-file configuration, command-line flag defaults and values computed at run time are not read by this version, so a limit set only there is not on this page. '
    + `Each row sits under the unit its path begins with, by rule ${member.unitRule.rule} version ${member.unitRule.ruleVersion}: a top-level directory, or the repository root.`)}</p>`;
  const clauses = [
    `${r.rule}: ${counted(r.candidates, 'candidate file', 'candidate files')}; ${r.observed} read, ${r.unknown} Unknown with no rows taken; ${r.secretPathsLeftOut} left out and not named, because a secret detector matches their path; ${r.setApart} set apart as vendored or generated paths; ${counted(r.valuesLeftOut, 'row', 'rows')} left out because the value checks refuse its line; ${counted(r.sequenceItemsNotRead, 'sequence item', 'sequence items')} not read; ${counted(r.rows, 'row', 'rows')}.`,
    ...(r.filesNotListed === 0 ? [] : [`${counted(r.filesNotListed, 'file', 'files')} counted and not listed.`]),
  ];
  const coverage = `<p class="map-coverage" data-epistemic="observed">${escape(clauses.join(' '))}</p>`;

  // Version 2.101 (syzygy-5dhm.146): the table carries its basis, a note before it and a marker ending every row.
  const basis: Basis = { id: 'cliffs-units', rules: [{ rule: r.rule, ruleVersion: r.ruleVersion }, member.unitRule], revision, population: 'read' };
  const head = `<tr><th scope="col">Unit</th><th scope="col">Files read</th><th scope="col">Constants</th><th scope="col">Configuration entries</th><th scope="col">Values Unknown</th>${BASIS_HEAD}</tr>`;
  const rows = member.units.map(u => `<tr data-cliffs-unit="${escape(u.unit ?? '.')}" data-epistemic="observed"><th scope="row">${escape(unitWords(u.unit))}</th><td>${u.files}</td><td>${u.constants}</td><td>${u.entries}</td><td>${u.valuesUnknown}</td>${basisCell(basis)}</tr>`).join('');
  const table = member.units.length === 0
    ? '<p>No file was read for limits and defaults, so no unit has a row.</p>'
    : `${basisNote(basis)}<div class="table-scroll"><table class="cliffs-units"><caption>${escape(`Limits and defaults per unit, as counts of what the rule read: ${counted(member.units.length, 'unit', 'units')} with a file read`)}${member.unitsNotListed === 0 ? '' : escape(`; ${counted(member.unitsNotListed, 'more unit', 'more units')} counted and not listed`)}</caption><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
  // The table counts only files read, so the Unknown files and the files left out for a secret path are named beside it as missing from
  // every row, never as zero.
  const unread = r.unknown + r.secretPathsLeftOut;
  const floor = unread === 0 ? ''
    : `<p class="cliffs-floor" data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> ${escape(`What ${counted(unread, 'candidate file that was not read sets', 'candidate files that were not read set')} is counted in no row, so each count is of the files read and never a total: a unit with no row may hold limits.`)}</p>`;

  const notListed = member.rowsNotListed === 0 ? '' : `<p>${escape(`${counted(member.rowsNotListed, 'more row is', 'more rows are')} counted in the table and not listed.`)}</p>`;
  const every = `<h2>Limits and defaults, by unit</h2>${member.rows.length === 0 ? '<p>No row is listed.</p>' : byUnit(member.rows, revision)}${notListed}`;

  const unknownFiles = r.files.filter(file => file.epistemic === 'unknown');
  const word = (file: LocalLimitsFile): string => `${file.unknownReason ?? ''}${file.parseFault === null ? '' : `, ${file.parseFault}`}`;
  const unknownNotListed = r.unknown - unknownFiles.length;
  const unknownItems = unknownFiles.map(file => `<li data-epistemic="unknown" data-unknown-reason="${fileReasonOf(file)}" data-cliffs-path="${escape(file.path)}" data-cliffs-file-reason="${escape(word(file))}"><span class="not-established">Not established.</span> ${escape(`${file.path}: which limits and defaults it sets is Unknown (${word(file)}).`)}</li>`).join('')
    + (unknownNotListed === 0 ? '' : `<li>${escape(`${counted(unknownNotListed, 'more file whose limits are Unknown is', 'more files whose limits are Unknown are')} counted and not listed.`)}</li>`);
  const unknown = `<h2>Files whose limits are Unknown</h2><ul class="cliffs-unknown" style="overflow-wrap:anywhere">${unknownItems === '' ? `<li>${r.candidates === 0 ? 'No candidate file.' : 'Every candidate file not left out or set apart was read.'}</li>` : unknownItems}</ul>`;

  return `${open}${note}${coverage}<h2>Per unit</h2>${table}${floor}${every}${unknown}${envelopeHtml}</section>`;
}

/** `machine.json`'s `limitsAndDefaults` member: the page and the member as the render derived it. */
export const cliffsMachine = (member: LocalLimitsAndDefaults): unknown => ({ page: CLIFFS_PAGE.path, ...member });

const FAILURE_KIND_WORDS: Readonly<Record<string, string>> = {
  error: 'an error call',
  panic: 'a panic or fatal call',
  log: 'an error or warning log call',
  'error-enum': 'an error-code enum member',
};
const MATCH_RULE_WORDS: Readonly<Record<string, string>> = {
  'closed-list': 'closed list',
  'assert-name-pattern': 'assert-name pattern',
};

function envelopeFileReasonOf(file: LocalInvariantsAndFailuresFile): string {
  const key = file.unknownReason ?? '';
  if (!Object.hasOwn(FILE_REASON, key)) throw new Error('invariants-and-failures: a file reason this version does not name');
  return FILE_REASON[key]!;
}
function failureKindWords(row: LocalFailureStringRow): string {
  if (!Object.hasOwn(FAILURE_KIND_WORDS, row.kind)) throw new Error('invariants-and-failures: a failure kind this version does not name');
  return FAILURE_KIND_WORDS[row.kind]!;
}
function matchRuleWords(row: LocalAssertionRow): string {
  if (!Object.hasOwn(MATCH_RULE_WORDS, row.matchRule)) throw new Error('invariants-and-failures: an assertion match rule this version does not name');
  return MATCH_RULE_WORDS[row.matchRule]!;
}

function assertionEntry(row: LocalAssertionRow, revision: string, rule: { readonly rule: string; readonly ruleVersion: number }): string {
  const attrs = `data-assertion-id="${escape(row.id)}" data-epistemic="observed" data-assertion-language="${escape(row.language)}" data-assertion-call="${escape(row.call)}" data-assertion-rule="${escape(row.matchRule)}" data-assertion-path="${escape(row.path)}" data-assertion-line="${row.line}"`;
  const where = `${row.call} (${row.language}, ${matchRuleWords(row)}) in ${row.path} at line ${row.line}:`;
  return `<li ${attrs}>${escape(where)} <q>${escape(row.quote)}</q> <span class="derived-mark">Derived by Syzygy</span>`
    + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; line ${row.line} of ${row.path}, blob ${row.blob}, quoted exactly but for its leading and trailing spaces and tabs; read by Syzygy by rule ${rule.rule} version ${rule.ruleVersion} at revision ${revision}.`)}</span></li>`;
}

function failureEntry(row: LocalFailureStringRow, revision: string, rule: { readonly rule: string; readonly ruleVersion: number }): string {
  const attrs = `data-failure-id="${escape(row.id)}" data-epistemic="observed" data-failure-kind="${escape(row.kind)}" data-failure-language="${escape(row.language)}" data-failure-call="${escape(row.call)}" data-failure-path="${escape(row.path)}" data-failure-line="${row.line}"`;
  const where = `${row.call}, ${failureKindWords(row)} (${row.language}), in ${row.path} at line ${row.line}: message`;
  return `<li ${attrs}>${escape(where)} <code>${escape(row.message)}</code>. <q>${escape(row.quote)}</q> <span class="derived-mark">Derived by Syzygy</span>`
    + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; line ${row.line} of ${row.path}, blob ${row.blob}, quoted exactly but for its leading and trailing spaces and tabs; read by Syzygy by rule ${rule.rule} version ${rule.ruleVersion} at revision ${revision}.`)}</span></li>`;
}

function groupedByUnit<T extends { readonly unit: string | null }>(rows: readonly T[], renderItem: (row: T) => string, listClass: string): string {
  const groups = new Map<string | null, T[]>();
  for (const row of rows) {
    const existing = groups.get(row.unit);
    if (existing === undefined) groups.set(row.unit, [row]); else existing.push(row);
  }
  const units = [...groups.keys()].sort((a, b) => (a === null ? -1 : b === null ? 1 : a < b ? -1 : a > b ? 1 : 0));
  return units.map((unit) => `<h4 style="overflow-wrap:anywhere">${escape(unitWords(unit))}</h4><ul class="${listClass}" style="overflow-wrap:anywhere">${groups.get(unit)!.map(renderItem).join('')}</ul>`).join('');
}

/** The invariants-and-failure-strings section rendered inside `reference/cliffs.html` (syzygy-5dhm.117, R23 S2). Pure; no script. */
export function invariantsAndFailuresSection(member: LocalInvariantsAndFailures, revision: string): string {
  const open = '<section id="invariants-and-failures"><h2>Invariants and failure strings</h2>';
  if (member.state !== 'derived') {
    return `${open}<p class="derived-unknown" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable"><span class="not-established">Not established.</span> ${escape(`Which assertion calls and failure strings the files at revision ${revision} write is Unknown at this render: the pinned tree could not be listed.`)}</p></section>`;
  }
  const r = member.recognizer;
  const note = `<p class="map-note">${escape(`Computed by Syzygy at this render from admitted source files of the tree at revision ${revision} under screening policy ${member.screeningPolicy.policyId} ${member.screeningPolicy.policyVersion}, read lexically by rules ${r.assertionRule.rule} version ${r.assertionRule.ruleVersion} and ${r.failureRule.rule} version ${r.failureRule.ruleVersion}. `
    + 'Each assertion call comes from its language\'s closed, versioned call-name list (plus C/C++ project macros matching *assert*); a call name outside the list yields nothing. '
    + 'Each failure string is a plain string literal passed directly to a closed, versioned error-returning, panic or error/warn log call, or a member of an error-code enum, screened by the unchanged secret detectors. '
    + `Each row sits under the unit its path begins with, by rule ${member.unitRule.rule} version ${member.unitRule.ruleVersion}: a top-level directory, or the repository root.`)}</p>`;
  const unsupportedFiles = r.unsupportedLanguages.reduce((n, item) => n + item.files, 0);
  const clauses = [
    `${r.assertionRule.rule} & ${r.failureRule.rule}: ${counted(r.candidates, 'candidate file', 'candidate files')}; ${r.observed} read, ${r.unknown} Unknown with no rows taken; ${counted(unsupportedFiles, 'file', 'files')} in languages without a call-name list; ${r.secretPathsLeftOut} left out and not named, because a secret detector matches their path; ${r.setApart} set apart as vendored or generated paths; ${counted(r.valuesLeftOut, 'row', 'rows')} left out because the value checks refuse its text; ${counted(r.assertions, 'assertion', 'assertions')}; ${counted(r.failureStrings, 'failure string', 'failure strings')}.`,
    ...(r.filesNotListed === 0 ? [] : [`${counted(r.filesNotListed, 'file', 'files')} counted and not listed.`]),
  ];
  const coverage = `<p class="map-coverage" data-epistemic="observed">${escape(clauses.join(' '))}</p>`;

  const unsupportedHtml = r.unsupportedLanguages.length === 0 ? ''
    : `<h3>Languages without a call-name list</h3><ul class="envelope-unsupported">${r.unsupportedLanguages.map((entry) => `<li data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent" data-unsupported-language="${escape(entry.language)}"><span class="not-established">Not established.</span> ${escape(`${entry.language} (${counted(entry.files, 'file', 'files')}): no closed assertion or failure-string call-name list exists for this language in version 1, so its invariants and failure strings are Unknown.`)}</li>`).join('')}</ul>`;

  const basis: Basis = { id: 'envelope-units', rules: [r.assertionRule, r.failureRule, member.unitRule], revision, population: 'read' };
  const head = `<tr><th scope="col">Unit</th><th scope="col">Files read</th><th scope="col">Assertions</th><th scope="col">Failure strings</th><th scope="col">Error</th><th scope="col">Panic</th><th scope="col">Log</th><th scope="col">Error enum</th>${BASIS_HEAD}</tr>`;
  const unitRows = member.units.map((u) => `<tr data-envelope-unit="${escape(u.unit ?? '.')}" data-epistemic="observed"><th scope="row">${escape(unitWords(u.unit))}</th><td>${u.files}</td><td>${u.assertions}</td><td>${u.failureStrings}</td><td>${u.byFailureKind['error'] ?? 0}</td><td>${u.byFailureKind['panic'] ?? 0}</td><td>${u.byFailureKind['log'] ?? 0}</td><td>${u.byFailureKind['error-enum'] ?? 0}</td>${basisCell(basis)}</tr>`).join('');
  const table = member.units.length === 0
    ? `<p data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> No supported source file was read for invariants or failure strings, so no unit has a row.</p>`
    : `${basisNote(basis)}<div class="table-scroll"><table class="envelope-units"><caption>${escape(`Assertions and failure strings per unit, as counts of what the rules read: ${counted(member.units.length, 'unit', 'units')} with a file read`)}${member.unitsNotListed === 0 ? '' : escape(`; ${counted(member.unitsNotListed, 'more unit', 'more units')} counted and not listed`)}</caption><thead>${head}</thead><tbody>${unitRows}</tbody></table></div>`;

  const unread = r.unknown + r.secretPathsLeftOut + unsupportedFiles;
  const floor = unread === 0 && r.valuesLeftOut === 0 ? ''
    : `<p class="envelope-floor" data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> ${escape(
      (unread > 0 ? `What ${counted(unread, 'candidate file that was not read writes', 'candidate files that were not read write')} is counted in no row` : '')
      + (unread > 0 && r.valuesLeftOut > 0 ? ', and ' : '')
      + (r.valuesLeftOut > 0 ? `${counted(r.valuesLeftOut, 'row', 'rows')} whose text failed the value or secret checks ${r.valuesLeftOut === 1 ? 'was' : 'were'} left out` : '')
      + ', so each count is of the files read and never a total.'
    )}</p>`;

  const gapSummary = `${r.observed} read, ${unread} not read${r.valuesLeftOut === 0 ? '' : `, ${counted(r.valuesLeftOut, 'row', 'rows')} left out by value checks`}`;
  const assertionBody = member.assertions.length > 0
    ? groupedByUnit(member.assertions, (row) => assertionEntry(row, revision, r.assertionRule), 'envelope-assertions')
    : r.harvestStatus.assertions === 'none-found'
      ? `<p data-epistemic="observed">${escape(`None found in the ${counted(r.observed, 'supported source file', 'supported source files')} read by rule ${r.assertionRule.rule} version ${r.assertionRule.ruleVersion}.`)}</p>`
      : `<p data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> ${escape(`No assertion was listed, and coverage is incomplete (${gapSummary}), so whether assertions exist is Unknown.`)}</p>`;
  const assertionsNotListed = member.assertionsNotListed === 0 ? '' : `<p>${escape(`${counted(member.assertionsNotListed, 'more assertion is', 'more assertions are')} counted in the table and not listed.`)}</p>`;
  const assertionsSection = `<h3>Invariants (assertion calls), by unit</h3>${assertionBody}${assertionsNotListed}`;

  const failureBody = member.failureStrings.length > 0
    ? groupedByUnit(member.failureStrings, (row) => failureEntry(row, revision, r.failureRule), 'envelope-failures')
    : r.harvestStatus.failureStrings === 'none-found'
      ? `<p data-epistemic="observed">${escape(`None found in the ${counted(r.observed, 'supported source file', 'supported source files')} read by rule ${r.failureRule.rule} version ${r.failureRule.ruleVersion}.`)}</p>`
      : `<p data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> ${escape(`No failure string was listed, and coverage is incomplete (${gapSummary}), so whether failure strings exist is Unknown.`)}</p>`;
  const failuresNotListed = member.failureStringsNotListed === 0 ? '' : `<p>${escape(`${counted(member.failureStringsNotListed, 'more failure string is', 'more failure strings are')} counted in the table and not listed.`)}</p>`;
  const failuresSection = `<h3>Failure surface (failure strings and error enums), by unit</h3>${failureBody}${failuresNotListed}`;

  const unknownFiles = r.files.filter((file) => file.epistemic === 'unknown');
  const word = (file: LocalInvariantsAndFailuresFile): string => `${file.unknownReason ?? ''}${file.parseFault === null ? '' : `, ${file.parseFault}`}`;
  const unknownNotListed = r.unknown - unknownFiles.length;
  const unknownItems = unknownFiles.map((file) => `<li data-epistemic="unknown" data-unknown-reason="${envelopeFileReasonOf(file)}" data-envelope-path="${escape(file.path)}" data-envelope-file-reason="${escape(word(file))}"><span class="not-established">Not established.</span> ${escape(`${file.path}: which assertions and failure strings it writes is Unknown (${word(file)}).`)}</li>`).join('')
    + (unknownNotListed === 0 ? '' : `<li>${escape(`${counted(unknownNotListed, 'more file whose assertions and failure strings are Unknown is', 'more files whose assertions and failure strings are Unknown are')} counted and not listed.`)}</li>`);
  const unknown = `<h3>Files whose invariants and failure strings are Unknown</h3><ul class="envelope-unknown" style="overflow-wrap:anywhere">${unknownItems === '' ? `<li>${r.candidates === 0 ? 'No candidate file.' : 'Every supported candidate file not left out or set apart was read.'}</li>` : unknownItems}</ul>`;

  return `${open}${note}${coverage}${unsupportedHtml}<h3>Per unit</h3>${table}${floor}${assertionsSection}${failuresSection}${unknown}</section>`;
}

/** `machine.json`'s `invariantsAndFailures` member: the page and the member as the render derived it. */
export const invariantsAndFailuresMachine = (member: LocalInvariantsAndFailures): unknown => ({ page: CLIFFS_PAGE.path, ...member });
