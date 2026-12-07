import type {
  LocalDocCommandRow,
  LocalDocCommandsAndFlags,
  LocalDocConfigDefaults,
  LocalDocConfigRow,
  LocalDocRow,
  LocalDocsAndCode,
  LocalDocsFile,
} from '@syzygy/polaris-generation-core/live';
import { BASIS_HEAD, basisCell, basisNote, type Basis } from './dossier-basis.js';
import { escapeHtml as escape } from './draft-preview.js';

/** The docs-and-code reference page (REQ-polaris-generation-034 version 2.48, syzygy-5dhm.119, pursuit move R24 slice 1; extended by
 * syzygy-5dhm.120, R24 slice 2): every path and identifier recognizer `doc-reference` v1 read in the admitted Markdown documents of the
 * pinned tree, plus (when `configDefaults` is present) bidirectional configuration-key and default reconciliation by rule
 * `doc-default` v1 against rule `limit-default` v1, yielding `disagrees`, `agrees`, `document-only`, `code-only` and `unknown`.
 * Every row is derived from admitted, screened repository blobs alone — never from the author's draft — so no disagreement can be hidden
 * by the author. Every row carries its label and evidence in the DOM text. No value or quote is a link. Pure; no script. */

export const DOCS_AND_CODE_PAGE = { path: 'reference/docs-and-code.html', title: 'Docs and code' } as const;

/** The page's legend: the same view switch as a map page's, so a sighted reader can open the evidence view. */
export const DOCS_AND_CODE_LEGEND = '<aside class="reading-legend" aria-label="How to read this page"><p class="view-switch"><a href="#evidence-view">Show the evidence view</a> · <a href="#content">Back to the reading view</a></p><span id="evidence-view"></span><ul>'
  + '<li><span class="derived-mark">Derived by Syzygy</span> marks a row Syzygy resolved against the pinned tree; the evidence view shows its label, Observed, and what the tree holds.</li>'
  + '<li><span class="not-established">Not established.</span> introduces an Unknown statement, whose reason follows in words.</li>'
  + '</ul></aside>';

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** RFC2-24's reason for each file `unknownReason`, as the rough-edges page gives it; a reason this version does not name refuses the page. */
const FILE_REASON: Readonly<Record<string, string>> = {
  'denied-path': 'excluded-content', 'unknown-extraction-class': 'excluded-content', 'not-utf8-text': 'excluded-content', 'secret-detector-match': 'excluded-content',
  'active-content': 'excluded-content', 'redacted-body': 'excluded-content', 'class-not-consented': 'unconsented-source-or-provider',
  'object-read-refused': 'source-uncaptured-or-unreachable', 'path-not-citable': 'mapping-coverage-absent', 'symbolic-link': 'mapping-coverage-absent',
  'over-read-limit': 'mapping-coverage-absent', 'too-large': 'mapping-coverage-absent', unparsed: 'mapping-coverage-absent',
};
/** Each doc-reference row `unknownReason`: its RFC2-24 reason and Syzygy's words for it. */
const ROW_REASON: Readonly<Record<string, { readonly reason: string; readonly words: string }>> = {
  'ambiguous-form': { reason: 'mapping-coverage-absent', words: 'its form is as often a name in prose as a path, and the tree lists no file or directory it names' },
  'outside-tree': { reason: 'source-uncaptured-or-unreachable', words: 'it climbs above the repository root, outside the tree' },
  submodule: { reason: 'source-uncaptured-or-unreachable', words: 'it lies in a submodule, whose tree is not in the clone' },
  'symbolic-link': { reason: 'source-uncaptured-or-unreachable', words: 'it lies at or under a symbolic link, which the rule does not follow' },
  'build-output-path': { reason: 'source-uncaptured-or-unreachable', words: 'it is a vendored or generated path, which a build or an install may make and the tree need not hold' },
  'code-not-fully-read': { reason: 'mapping-coverage-absent', words: 'no code file read holds it, and not every code file the rule searches was read' },
};
/** Each config-default row `unknownReason`: its RFC2-24 reason and Syzygy's words for it. */
const CONFIG_ROW_REASON: Readonly<Record<string, { readonly reason: string; readonly words: string }>> = {
  'code-not-fully-read': { reason: 'mapping-coverage-absent', words: 'no source constant or configuration entry read defines this key, and not every candidate file of rule limit-default version 1 was read whole' },
  'docs-not-fully-read': { reason: 'mapping-coverage-absent', words: 'no admitted Markdown document read names this key, and not every candidate Markdown document was read whole' },
  'ambiguous-code-default': { reason: 'mapping-coverage-absent', words: 'more than one source or configuration line defines this key with differing or non-literal values, so no single code default can be chosen lexically' },
  'doc-value-not-literal': { reason: 'mapping-coverage-absent', words: 'the documented default is not a single literal value this rule compares' },
  'code-value-not-literal': { reason: 'mapping-coverage-absent', words: 'the code or configuration default is not a literal value rule limit-default version 1 reads' },
  'expression-not-evaluated': { reason: 'mapping-coverage-absent', words: 'at least one side is an arithmetic expression written differently on each side, and Syzygy evaluates no expression' },
  'incompatible-value-types': { reason: 'mapping-coverage-absent', words: 'the documented default and the code or configuration default have different value types, so comparing them lexically would guess' },
  'value-not-comparable': { reason: 'mapping-coverage-absent', words: 'the written literal cannot be parsed into a comparable canonical value without guessing' },
};
/** Each command-and-flag row `unknownReason`: its RFC2-24 reason and Syzygy's words for it. */
const COMMAND_ROW_REASON: Readonly<Record<string, { readonly reason: string; readonly words: string }>> = {
  'code-not-fully-read': { reason: 'mapping-coverage-absent', words: 'no supported code file read defines this command or flag, and not every code file in the repository was read whole by rule doc-command-flag version 1' },
  'docs-not-fully-read': { reason: 'mapping-coverage-absent', words: 'no admitted Markdown document read names this command or flag, and not every candidate Markdown document was read whole' },
  'code-default-not-stated': { reason: 'mapping-coverage-absent', words: 'the command or flag is defined in code with no literal default stated on its definition, so the documented default cannot be compared lexically' },
  'ambiguous-code-default': { reason: 'mapping-coverage-absent', words: 'more than one code definition of this flag states differing or non-literal defaults, so no single code default can be chosen lexically' },
  'doc-value-not-literal': { reason: 'mapping-coverage-absent', words: 'the documented flag default is not a single literal value this rule compares' },
  'code-value-not-literal': { reason: 'mapping-coverage-absent', words: 'the code flag default is not a literal value rule doc-command-flag version 1 reads' },
  'expression-not-evaluated': { reason: 'mapping-coverage-absent', words: 'at least one side is an arithmetic expression written differently on each side, and Syzygy evaluates no expression' },
  'incompatible-value-types': { reason: 'mapping-coverage-absent', words: 'the documented flag default and the code flag default have different value types, so comparing them lexically would guess' },
  'value-not-comparable': { reason: 'mapping-coverage-absent', words: 'the written literal cannot be parsed into a comparable canonical value without guessing' },
};
function lookup<T>(table: Readonly<Record<string, T>>, key: string | null, what: string): T {
  if (key === null || !Object.hasOwn(table, key)) throw new Error(`docs and code: a ${what} this version does not name`);
  return table[key]!;
}

const formWords = (row: LocalDocRow): string => `${row.form === 'path' ? 'Path' : 'Identifier'} ${row.value}, ${row.written === 'link' ? 'a link' : 'a code span'} in ${row.document} at line ${row.line}:`;

function rowEntry(row: LocalDocRow, revision: string): string {
  const open = `<li data-doc-row-id="${escape(row.id)}" data-epistemic="${row.epistemic}" data-doc-outcome="${escape(row.outcome)}" data-doc-path="${escape(row.document)}" data-doc-line="${row.line}"`;
  const head = `${escape(formWords(row))} <q>${escape(row.quote)}</q>${row.quoteExcerpt ? ` ${escape('(an exact excerpt of the line)')}` : ''}`;
  if (row.outcome === 'unknown') {
    const why = lookup(ROW_REASON, row.unknownReason, 'row reason');
    return `${open} data-unknown-reason="${why.reason}">${head} <span class="not-established">Not established.</span> ${escape(`Whether the tree holds what it names is Unknown: ${why.words}.`)}</li>`;
  }
  const r = row.resolution;
  const held = row.outcome === 'document-only'
    ? (row.form === 'path' ? 'the pinned tree lists no file or directory at the path it names' : 'no code file the rule searches holds that name as an identifier token, and every one was read')
    : r === null ? '' : r.entry === 'identifier'
      ? `the identifier token occurs in ${r.searched === 'code-text' ? 'the code text (comments and strings blanked)' : r.searched === 'comment-or-string' ? 'a comment or a string, not the code text,' : 'the file text'} of ${r.path} at line ${r.line}, blob ${r.blob}`
      : `the pinned tree lists a ${r.entry} at ${r.path}`;
  const outcome = row.outcome === 'document-only' ? 'Document only' : 'Resolves';
  return `${open}>${head} ${escape(`${outcome}.`)} <span class="derived-mark">Derived by Syzygy</span>`
    + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; ${held}; read by Syzygy by rule doc-reference version 1 at revision ${revision}.`)}</span></li>`;
}

function configDocPart(doc: NonNullable<LocalDocConfigRow['doc']>): string {
  const written = doc.written === 'table' ? 'table row' : 'inline default';
  return `${escape(`Document (${written}) ${doc.document} at line ${doc.line} states ${doc.value}:`)} <q>${escape(doc.quote)}</q>${doc.quoteExcerpt ? ` ${escape('(an exact excerpt of the line)')}` : ''}`;
}

function configCodePart(code: NonNullable<LocalDocConfigRow['code']>): string {
  const valueWords = code.value === null ? 'a non-literal value' : code.value;
  return `${escape(`Code (${code.source}, ${code.kind}) ${code.path} at line ${code.line} sets ${valueWords}:`)} <q>${escape(code.quote)}</q>`;
}

function configRowEntry(row: LocalDocConfigRow, cfg: Extract<LocalDocConfigDefaults, { state: 'derived' }>, revision: string): string {
  const attrs = [
    `data-doc-default-id="${escape(row.id)}"`,
    `data-epistemic="${row.epistemic}"`,
    `data-doc-default-outcome="${escape(row.outcome)}"`,
    `data-doc-default-key="${escape(row.key)}"`,
    ...(row.doc === null ? [] : [`data-doc-path="${escape(row.doc.document)}"`, `data-doc-line="${row.doc.line}"`]),
    ...(row.code === null ? [] : [`data-code-path="${escape(row.code.path)}"`, `data-code-line="${row.code.line}"`]),
  ].join(' ');
  const parts = [
    `<strong>${escape(row.key)}</strong>:`,
    ...(row.doc === null ? [] : [configDocPart(row.doc)]),
    ...(row.code === null ? [] : [configCodePart(row.code)]),
  ].join(' ');
  const rulesWords = `rules ${cfg.rule.rule} version ${cfg.rule.ruleVersion} and ${cfg.codeRule.rule} version ${cfg.codeRule.ruleVersion}`;

  if (row.outcome === 'unknown') {
    const why = lookup(CONFIG_ROW_REASON, row.unknownReason, 'default row reason');
    return `<li ${attrs} data-unknown-reason="${why.reason}">${parts} <span class="not-established">Not established.</span> ${escape(`Reconciliation of ${row.key} is Unknown: ${why.words}.`)}</li>`;
  }
  if (row.outcome === 'disagrees') {
    const doc = row.doc!, code = row.code!;
    return `<li ${attrs}>${parts} ${escape('Disagrees.')} <span class="derived-mark">Derived by Syzygy</span>`
      + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; document ${doc.document} line ${doc.line} states ${doc.value} while ${code.path} line ${code.line} (blob ${code.blob}) sets ${code.value ?? ''}; read by Syzygy by ${rulesWords} at revision ${revision}.`)}</span></li>`;
  }
  if (row.outcome === 'agrees') {
    const doc = row.doc!, code = row.code!;
    return `<li ${attrs}>${parts} ${escape('Agrees.')} <span class="derived-mark">Derived by Syzygy</span>`
      + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; document ${doc.document} line ${doc.line} (${doc.value}) matches ${code.path} line ${code.line} (blob ${code.blob}, ${code.value ?? ''}); read by Syzygy by ${rulesWords} at revision ${revision}.`)}</span></li>`;
  }
  if (row.outcome === 'code-only') {
    const code = row.code!;
    return `<li ${attrs}>${parts} ${escape('Code only.')} <span class="derived-mark">Derived by Syzygy</span>`
      + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; defined in ${code.path} at line ${code.line} (blob ${code.blob}) and named in no admitted Markdown document, with every candidate document read; read by Syzygy by ${rulesWords} at revision ${revision}.`)}</span></li>`;
  }
  const doc = row.doc!;
  return `<li ${attrs}>${parts} ${escape('Document only.')} <span class="derived-mark">Derived by Syzygy</span>`
    + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; stated in ${doc.document} at line ${doc.line} and defined in no source constant or configuration file read by rule ${cfg.codeRule.rule} version ${cfg.codeRule.ruleVersion}, with every candidate file read whole; read by Syzygy by ${rulesWords} at revision ${revision}.`)}</span></li>`;
}

function commandDocPart(doc: NonNullable<LocalDocCommandRow['doc']>): string {
  const written = doc.written === 'table' ? 'table row' : doc.written === 'inline' ? 'inline cue' : 'code span';
  const valuePart = doc.value === null ? 'names' : `states default ${doc.value}`;
  return `${escape(`Document (${written}) ${doc.document} at line ${doc.line} ${valuePart}:`)} <q>${escape(doc.quote)}</q>${doc.quoteExcerpt ? ` ${escape('(an exact excerpt of the line)')}` : ''}`;
}

function commandCodePart(code: NonNullable<LocalDocCommandRow['code']>): string {
  const valuePart = code.value === null ? 'defines' : `sets default ${code.value}`;
  return `${escape(`Code (${code.language}) ${code.path} at line ${code.line} ${valuePart}:`)} <q>${escape(code.quote)}</q>`;
}

function commandRowEntry(row: LocalDocCommandRow, cmd: Extract<LocalDocCommandsAndFlags, { state: 'derived' }>, revision: string): string {
  const attrs = [
    `data-doc-cmd-id="${escape(row.id)}"`,
    `data-epistemic="${row.epistemic}"`,
    `data-doc-cmd-outcome="${escape(row.outcome)}"`,
    `data-doc-cmd-kind="${escape(row.kind)}"`,
    `data-doc-cmd-name="${escape(row.name)}"`,
    ...(row.doc === null ? [] : [`data-doc-path="${escape(row.doc.document)}"`, `data-doc-line="${row.doc.line}"`]),
    ...(row.code === null ? [] : [`data-code-path="${escape(row.code.path)}"`, `data-code-line="${row.code.line}"`]),
  ].join(' ');
  const label = row.kind === 'command' ? 'Command' : 'Flag';
  const parts = [
    `${label} <strong>${escape(row.name)}</strong>:`,
    ...(row.doc === null ? [] : [commandDocPart(row.doc)]),
    ...(row.code === null ? [] : [commandCodePart(row.code)]),
  ].join(' ');
  const ruleWords = `rule ${cmd.rule.rule} version ${cmd.rule.ruleVersion}`;

  if (row.outcome === 'unknown') {
    const why = lookup(COMMAND_ROW_REASON, row.unknownReason, 'command row reason');
    return `<li ${attrs} data-unknown-reason="${why.reason}">${parts} <span class="not-established">Not established.</span> ${escape(`Reconciliation of ${row.name} is Unknown: ${why.words}.`)}</li>`;
  }
  if (row.outcome === 'disagrees') {
    const doc = row.doc!, code = row.code!;
    return `<li ${attrs}>${parts} ${escape('Disagrees.')} <span class="derived-mark">Derived by Syzygy</span>`
      + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; document ${doc.document} line ${doc.line} states ${doc.value ?? ''} while ${code.path} line ${code.line} (blob ${code.blob}) sets ${code.value ?? ''}; read by Syzygy by ${ruleWords} at revision ${revision}.`)}</span></li>`;
  }
  if (row.outcome === 'agrees') {
    const doc = row.doc!, code = row.code!;
    return `<li ${attrs}>${parts} ${escape('Agrees.')} <span class="derived-mark">Derived by Syzygy</span>`
      + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; document ${doc.document} line ${doc.line} (${doc.value ?? ''}) matches ${code.path} line ${code.line} (blob ${code.blob}, ${code.value ?? ''}); read by Syzygy by ${ruleWords} at revision ${revision}.`)}</span></li>`;
  }
  if (row.outcome === 'resolves') {
    const code = row.code!;
    return `<li ${attrs}>${parts} ${escape('Resolves.')} <span class="derived-mark">Derived by Syzygy</span>`
      + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; defined in ${code.path} at line ${code.line} (blob ${code.blob}) with no default value compared; read by Syzygy by ${ruleWords} at revision ${revision}.`)}</span></li>`;
  }
  if (row.outcome === 'code-only') {
    const code = row.code!;
    return `<li ${attrs}>${parts} ${escape('Code only.')} <span class="derived-mark">Derived by Syzygy</span>`
      + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; defined in ${code.path} at line ${code.line} (blob ${code.blob}) and named in no admitted Markdown document, with every candidate document read; read by Syzygy by ${ruleWords} at revision ${revision}.`)}</span></li>`;
  }
  const doc = row.doc!;
  return `<li ${attrs}>${parts} ${escape('Document only.')} <span class="derived-mark">Derived by Syzygy</span>`
    + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; named in ${doc.document} at line ${doc.line} and defined in no code file read by ${ruleWords}, with every code file read whole; read by Syzygy by ${ruleWords} at revision ${revision}.`)}</span></li>`;
}

function commandList(rows: readonly LocalDocCommandRow[], cmd: Extract<LocalDocCommandsAndFlags, { state: 'derived' }>, revision: string): string {
  return `<ul class="docs-and-code-commands" style="overflow-wrap:anywhere">${rows.map(row => commandRowEntry(row, cmd, revision)).join('')}</ul>`;
}

/** Rows grouped by document, in the member's order. A path or value has no space to break at, so each list wraps anywhere: the page fits
 * 390 CSS pixels. */
function byDocument(rows: readonly LocalDocRow[], revision: string): string {
  const groups = new Map<string, LocalDocRow[]>();
  for (const row of rows) groups.set(row.document, [...(groups.get(row.document) ?? []), row]);
  return [...groups].map(([document, list]) => `<h3 style="overflow-wrap:anywhere">${escape(document)}</h3><ul class="docs-and-code" style="overflow-wrap:anywhere">${list.map(row => rowEntry(row, revision)).join('')}</ul>`).join('');
}

function configList(rows: readonly LocalDocConfigRow[], cfg: Extract<LocalDocConfigDefaults, { state: 'derived' }>, revision: string): string {
  return `<ul class="docs-and-code-defaults" style="overflow-wrap:anywhere">${rows.map(row => configRowEntry(row, cfg, revision)).join('')}</ul>`;
}

const fileWord = (file: LocalDocsFile): string => `${file.unknownReason ?? ''}${file.parseFault === null ? '' : `, ${file.parseFault}`}`;
function unknownFiles(files: readonly LocalDocsFile[], total: number, what: string): string {
  const listed = files.filter(file => file.epistemic === 'unknown');
  const items = listed.map(file => `<li data-epistemic="unknown" data-unknown-reason="${lookup(FILE_REASON, file.unknownReason, 'file reason')}" data-docs-path="${escape(file.path)}" data-docs-file-reason="${escape(fileWord(file))}"><span class="not-established">Not established.</span> ${escape(`${file.path}: what it ${what} is Unknown (${fileWord(file)}).`)}</li>`).join('');
  const more = total - listed.length;
  return items + (more === 0 ? '' : `<li>${escape(`${counted(more, 'more such file is', 'more such files are')} counted and not listed.`)}</li>`);
}

/** The page's main content: its section, from the member and the revision of the derived record the render holds. */
export function docsAndCodePage(member: LocalDocsAndCode, revision: string): string {
  const open = `<section id="docs-and-code" data-reading-level="1" data-topics=""><h1>${DOCS_AND_CODE_PAGE.title}</h1>`;
  if (member.state !== 'derived') {
    return `${open}<p class="derived-unknown" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable"><span class="not-established">Not established.</span> ${escape(`Which paths and identifiers the documents at revision ${revision} name, and what the tree holds of them, is Unknown at this render: the pinned tree could not be listed.`)}</p></section>`;
  }
  const d = member.documents, c = member.code;
  const cfg = member.configurationDefaults;
  const cfgDerived = cfg !== undefined && cfg.state === 'derived' ? cfg : undefined;
  const cmd = member.commandsAndFlags;
  const cmdDerived = cmd !== undefined && cmd.state === 'derived' ? cmd : undefined;

  const note = `<p class="map-note">${escape(`Computed by Syzygy at this render from the Markdown documents of the tree at revision ${revision} that the bound screening policy ${member.screeningPolicy.policyId} ${member.screeningPolicy.policyVersion} admits, read by rule ${member.rule.rule} version ${member.rule.ruleVersion}. `
    + 'It reads the content of each inline code span and the destination of each inline link outside fenced code, nothing else. A span is a path when it is slash-joined segments, a bare name with a listed extension, or a dotfile; an identifier when it is names joined by a dot or :: carrying an underscore, a capital after a lowercase letter, a separator or (). '
    + 'A path resolves when the tree lists a file or a directory at it, from the repository root or the document\'s directory (a link from the document\'s directory only), or, for a code span not starting ./ or ../, where a listed path ends with it after a slash, so a bare name resolves by a file name; otherwise it is document only. '
    + 'An identifier resolves when its last name occurs as an identifier token in a code file read, in the code text with comments and strings blanked for Python, JavaScript, TypeScript, Go and Java, then in their comments and strings, and in the whole text otherwise; it is document only only when every code file the rule searches was read. '
    + 'A path at or under a symbolic link or a submodule is Unknown, and one naming a directory that holds only paths a secret detector matches is left out. HTML comments and indented code blocks are read as prose, and the outer link around a linked image is counted, not read. '
    + (cfgDerived !== undefined
      ? `Configuration keys and stated literal defaults in Markdown tables and inline default cues are also reconciled in both directions by rule ${cfgDerived.rule.rule} version ${cfgDerived.rule.ruleVersion} against rule ${cfgDerived.codeRule.rule} version ${cfgDerived.codeRule.ruleVersion}: matching comparable literals agree, differing comparable literals disagree with both the document line and the code line shown, undocumented code keys are code only when every candidate document was read, and undecidable rows stay Unknown. Every row is derived directly from admitted, screened repository files, never from the author's draft, so no disagreement can be hidden by the author.`
      : 'A row says what the tree holds, never that a document is wrong; no stated value is compared, so no row agrees or disagrees, and code that no document names is not listed at this version.')
    + (cmdDerived !== undefined
      ? ` CLI commands and flags are also reconciled in both directions by rule ${cmdDerived.rule.rule} version ${cmdDerived.rule.ruleVersion}: documented names defined in code without default comparison resolve, comparable literal defaults agree or disagree with both lines shown, absent entries are document only or code only when the opposite side was read whole, and undecidable rows stay Unknown.`
      : ''))}</p>`;

  const coverage = `<p class="map-coverage" data-epistemic="observed">${escape([
    `Documents: ${counted(d.candidates, 'candidate', 'candidates')}; ${d.observed} read, ${d.unknown} Unknown; ${d.secretPathsLeftOut} left out and not named, because a secret detector matches their path; ${d.setApart} set apart as vendored or generated paths; ${counted(d.spansNotChecked, 'code span', 'code spans')} and ${counted(d.linksNotChecked, 'link', 'links')} of a form the rule does not read; ${counted(d.valuesLeftOut, 'row', 'rows')} left out because the value checks refuse it.`,
    c.read
      ? `Code files searched for identifiers: ${counted(c.candidates, 'candidate', 'candidates')}; ${c.observed} read, ${c.unknown} Unknown; ${c.secretPathsLeftOut} left out and not named; ${c.setApart} set apart and not searched.`
      : `No row is an identifier, so no code file was read (${counted(c.candidates, 'candidate', 'candidates')}).`,
    ...(cfgDerived === undefined ? [] : [
      `Configuration keys and defaults: ${counted(cfgDerived.tableRowsNotChecked, 'table row', 'table rows')} and ${counted(cfgDerived.inlineCuesNotChecked, 'inline cue', 'inline cues')} not checked; ${counted(cfgDerived.valuesLeftOut, 'row', 'rows')} left out because the value checks refuse it.`,
    ]),
    ...(cmdDerived === undefined ? [] : [
      `CLI commands and flags: ${counted(cmdDerived.codeFilesRead, 'supported code file', 'supported code files')} read, ${cmdDerived.codeFilesUnknown} Unknown, ${counted(cmdDerived.unsupportedCodeFiles, 'unsupported-language code file', 'unsupported-language code files')}; ${counted(cmdDerived.tableRowsNotChecked, 'table row', 'table rows')} and ${counted(cmdDerived.inlineCuesNotChecked, 'inline cue', 'inline cues')} not checked; ${counted(cmdDerived.valuesLeftOut, 'row', 'rows')} left out because the value checks refuse it.`,
    ]),
  ].join(' '))}</p>`;

  const k = member.counts;
  // Version 2.101 (syzygy-5dhm.146): each table carries its basis, a note before it and a marker ending every row.
  const basis: Basis = { id: 'docs-and-code', rules: [member.rule], revision, population: 'docs' };
  const configBasis: Basis | undefined = cfgDerived === undefined ? undefined : { id: 'docs-and-code-defaults', rules: [cfgDerived.rule, cfgDerived.codeRule], revision, population: 'read' };
  const cmdBasis: Basis | undefined = cmdDerived === undefined ? undefined : { id: 'docs-and-code-commands', rules: [cmdDerived.rule], revision, population: 'read' };
  const cmdClassRows = cmdDerived === undefined ? ''
    : `<tr data-epistemic="observed" data-doc-class="cmd-disagrees"><th scope="row">Disagrees (commands and flags)</th><td>${cmdDerived.counts.disagrees}</td>${basisCell(cmdBasis!)}</tr>`
      + `<tr data-epistemic="observed" data-doc-class="cmd-agrees"><th scope="row">Agrees (commands and flags)</th><td>${cmdDerived.counts.agrees}</td>${basisCell(cmdBasis!)}</tr>`
      + `<tr data-epistemic="observed" data-doc-class="cmd-resolves"><th scope="row">Resolves (commands and flags)</th><td>${cmdDerived.counts.resolves}</td>${basisCell(cmdBasis!)}</tr>`
      + `<tr data-epistemic="observed" data-doc-class="cmd-document-only"><th scope="row">Document only (commands and flags)</th><td>${cmdDerived.counts.documentOnly}</td>${basisCell(cmdBasis!)}</tr>`
      + `<tr data-epistemic="observed" data-doc-class="cmd-code-only"><th scope="row">Code only (commands and flags)</th><td>${cmdDerived.counts.codeOnly}</td>${basisCell(cmdBasis!)}</tr>`
      + `<tr data-epistemic="unknown" data-doc-class="cmd-unknown"><th scope="row">Unknown (commands and flags)</th><td>${cmdDerived.counts.unknown}</td>${basisCell(cmdBasis!)}</tr>`;
  const classes = cfgDerived === undefined && cmdDerived === undefined
    ? `${basisNote(basis)}<div class="table-scroll"><table class="docs-and-code-classes"><caption>Rows by class</caption><thead><tr><th scope="col">Class</th><th scope="col">Rows</th>${BASIS_HEAD}</tr></thead><tbody>`
      + `<tr data-epistemic="observed"><th scope="row">Resolves</th><td>${k.resolves}</td>${basisCell(basis)}</tr><tr data-epistemic="observed"><th scope="row">Document only</th><td>${k.documentOnly}</td>${basisCell(basis)}</tr>`
      + `<tr data-epistemic="unknown"><th scope="row">Unknown</th><td>${k.unknown}</td>${basisCell(basis)}</tr></tbody></table></div>`
    : `${basisNote(basis)}${configBasis === undefined ? '' : basisNote(configBasis)}${cmdBasis === undefined ? '' : basisNote(cmdBasis)}<div class="table-scroll"><table class="docs-and-code-classes"><caption>Rows by class</caption><thead><tr><th scope="col">Class</th><th scope="col">Rows</th>${BASIS_HEAD}</tr></thead><tbody>`
      + (cfgDerived === undefined ? ''
        : `<tr data-epistemic="observed" data-doc-class="disagrees"><th scope="row">Disagrees</th><td>${cfgDerived.counts.disagrees}</td>${basisCell(configBasis!)}</tr>`
          + `<tr data-epistemic="observed" data-doc-class="agrees"><th scope="row">Agrees</th><td>${cfgDerived.counts.agrees}</td>${basisCell(configBasis!)}</tr>`)
      + `<tr data-epistemic="observed" data-doc-class="resolves"><th scope="row">Resolves</th><td>${k.resolves}</td>${basisCell(basis)}</tr>`
      + `<tr data-epistemic="observed" data-doc-class="document-only"><th scope="row">Document only (references)</th><td>${k.documentOnly}</td>${basisCell(basis)}</tr>`
      + (cfgDerived === undefined ? ''
        : `<tr data-epistemic="observed" data-doc-class="default-document-only"><th scope="row">Document only (configuration defaults)</th><td>${cfgDerived.counts.documentOnly}</td>${basisCell(configBasis!)}</tr>`
          + `<tr data-epistemic="observed" data-doc-class="code-only"><th scope="row">Code only</th><td>${cfgDerived.counts.codeOnly}</td>${basisCell(configBasis!)}</tr>`)
      + `<tr data-epistemic="unknown" data-doc-class="unknown"><th scope="row">Unknown (references)</th><td>${k.unknown}</td>${basisCell(basis)}</tr>`
      + (cfgDerived === undefined ? ''
        : `<tr data-epistemic="unknown" data-doc-class="default-unknown"><th scope="row">Unknown (configuration defaults)</th><td>${cfgDerived.counts.unknown}</td>${basisCell(configBasis!)}</tr>`)
      + cmdClassRows
      + '</tbody></table></div>';

  const read = d.files.filter(file => file.epistemic === 'observed');
  const perDoc = read.length === 0 ? '<p>No document was read, so no document has a row.</p>'
    : `<div class="table-scroll"><table class="docs-and-code-documents"><caption>${escape(`Rows per document read: ${counted(read.length, 'document', 'documents')} listed`)}</caption><thead><tr><th scope="col">Document</th><th scope="col">Resolves</th><th scope="col">Document only</th><th scope="col">Unknown</th>${BASIS_HEAD}</tr></thead><tbody>`
      + read.map(file => `<tr data-docs-document="${escape(file.path)}" data-epistemic="observed"><th scope="row">${escape(file.path)}</th><td>${file.resolves ?? 0}</td><td>${file.documentOnly ?? 0}</td><td>${file.unknown ?? 0}</td>${basisCell(basis)}</tr>`).join('')
      + '</tbody></table></div>';
  const unread = d.unknown + d.secretPathsLeftOut;
  const floor = unread === 0 ? ''
    : `<p class="docs-and-code-floor" data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> ${escape(`What ${counted(unread, 'document that was not read names', 'documents that were not read name')} is in no row, so each count is of the documents read and never a total.`)}</p>`;

  const configUnknownBlock = cfg !== undefined && cfg.state === 'unknown'
    ? `<p class="derived-unknown" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable"><span class="not-established">Not established.</span> ${escape(`Configuration keys and defaults at revision ${revision} are Unknown at this render: ${cfg.why}.`)}</p>`
    : '';
  const configFloor = cfgDerived !== undefined && (!cfgDerived.codeComplete || !cfgDerived.docsComplete)
    ? `<p class="docs-and-code-defaults-floor" data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> ${escape(`Configuration-default reconciliation is partial (${[!cfgDerived.docsComplete ? 'not every candidate document was read' : '', !cfgDerived.codeComplete ? 'not every code or configuration candidate was read whole' : ''].filter(Boolean).join('; ')}), so absent keys on the unread side stay Unknown.`)}</p>`
    : '';
  const cmdUnknownBlock = cmd !== undefined && cmd.state === 'unknown'
    ? `<p class="derived-unknown" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable"><span class="not-established">Not established.</span> ${escape(`CLI commands and flags at revision ${revision} are Unknown at this render: ${cmd.why}.`)}</p>`
    : '';
  const cmdFloor = cmdDerived !== undefined && (!cmdDerived.codeComplete || !cmdDerived.docsComplete)
    ? `<p class="docs-and-code-commands-floor" data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> ${escape(`CLI command and flag reconciliation is partial (${[!cmdDerived.docsComplete ? 'not every candidate document was read' : '', !cmdDerived.codeComplete ? (cmdDerived.unsupportedCodeFiles > 0 ? `${counted(cmdDerived.unsupportedCodeFiles, 'code file uses', 'code files use')} a language outside rule doc-command-flag version 1 or not every code file was read whole` : 'not every code file was read whole') : ''].filter(Boolean).join('; ')}), so absent commands or flags on the unread side stay Unknown.`)}</p>`
    : '';

  const disagreesSection = (): string => {
    if (cfgDerived === undefined && cmdDerived === undefined) return '';
    const cfgRows = cfgDerived === undefined ? [] : cfgDerived.rows.filter(row => row.outcome === 'disagrees');
    const cmdRows = cmdDerived === undefined ? [] : cmdDerived.rows.filter(row => row.outcome === 'disagrees');
    if (cfgRows.length === 0 && cmdRows.length === 0) {
      return `<h2>Disagrees</h2><p>${cmdDerived === undefined ? 'No listed configuration default disagrees.' : 'No listed configuration default or flag default disagrees.'}</p>`;
    }
    return `<h2>Disagrees</h2>${cfgRows.length === 0 ? '' : configList(cfgRows, cfgDerived!, revision)}${cmdRows.length === 0 ? '' : commandList(cmdRows, cmdDerived!, revision)}`;
  };
  const codeOnlySection = (): string => {
    if (cfgDerived === undefined && cmdDerived === undefined) return '';
    const cfgRows = cfgDerived === undefined ? [] : cfgDerived.rows.filter(row => row.outcome === 'code-only');
    const cmdRows = cmdDerived === undefined ? [] : cmdDerived.rows.filter(row => row.outcome === 'code-only');
    if (cfgRows.length === 0 && cmdRows.length === 0) {
      return `<h2>Code only</h2><p>${cmdDerived === undefined ? 'No listed configuration key is code only.' : 'No listed configuration key, command or flag is code only.'}</p>`;
    }
    return `<h2>Code only</h2>${cfgRows.length === 0 ? '' : configList(cfgRows, cfgDerived!, revision)}${cmdRows.length === 0 ? '' : commandList(cmdRows, cmdDerived!, revision)}`;
  };
  const docOnlySection = (): string => {
    const refRows = member.rows.filter(row => row.outcome === 'document-only');
    const cfgRows = cfgDerived === undefined ? [] : cfgDerived.rows.filter(row => row.outcome === 'document-only');
    const cmdRows = cmdDerived === undefined ? [] : cmdDerived.rows.filter(row => row.outcome === 'document-only');
    if (refRows.length === 0 && cfgRows.length === 0 && cmdRows.length === 0) return '<h2>Document only</h2><p>No listed row is document only.</p>';
    return `<h2>Document only</h2>${cfgRows.length === 0 ? '' : configList(cfgRows, cfgDerived!, revision)}${cmdRows.length === 0 ? '' : commandList(cmdRows, cmdDerived!, revision)}${refRows.length === 0 ? '' : byDocument(refRows, revision)}`;
  };
  const unknownSection = (): string => {
    const refRows = member.rows.filter(row => row.outcome === 'unknown');
    const cfgRows = cfgDerived === undefined ? [] : cfgDerived.rows.filter(row => row.outcome === 'unknown');
    const cmdRows = cmdDerived === undefined ? [] : cmdDerived.rows.filter(row => row.outcome === 'unknown');
    if (refRows.length === 0 && cfgRows.length === 0 && cmdRows.length === 0) return '<h2>Unknown</h2><p>No listed row is Unknown.</p>';
    return `<h2>Unknown</h2>${cfgRows.length === 0 ? '' : configList(cfgRows, cfgDerived!, revision)}${cmdRows.length === 0 ? '' : commandList(cmdRows, cmdDerived!, revision)}${refRows.length === 0 ? '' : byDocument(refRows, revision)}`;
  };
  const agreesSection = (): string => {
    if (cfgDerived === undefined && cmdDerived === undefined) return '';
    const cfgRows = cfgDerived === undefined ? [] : cfgDerived.rows.filter(row => row.outcome === 'agrees');
    const cmdRows = cmdDerived === undefined ? [] : cmdDerived.rows.filter(row => row.outcome === 'agrees');
    if (cfgRows.length === 0 && cmdRows.length === 0) {
      return `<h2>Agrees</h2><p>${cmdDerived === undefined ? 'No listed configuration default agrees.' : 'No listed configuration default or flag default agrees.'}</p>`;
    }
    return `<h2>Agrees</h2>${cfgRows.length === 0 ? '' : configList(cfgRows, cfgDerived!, revision)}${cmdRows.length === 0 ? '' : commandList(cmdRows, cmdDerived!, revision)}`;
  };
  const resolvesSection = (): string => {
    const refRows = member.rows.filter(row => row.outcome === 'resolves');
    const cmdRows = cmdDerived === undefined ? [] : cmdDerived.rows.filter(row => row.outcome === 'resolves');
    if (refRows.length === 0 && cmdRows.length === 0) return '<h2>Resolves</h2><p>No listed row resolves.</p>';
    return `<h2>Resolves</h2>${cmdRows.length === 0 ? '' : commandList(cmdRows, cmdDerived!, revision)}${refRows.length === 0 ? '' : byDocument(refRows, revision)}`;
  };

  const notListed = member.rowsNotListed === 0 ? '' : `<p>${escape(`${counted(member.rowsNotListed, 'more row is', 'more rows are')} counted in the table and not listed.`)}</p>`;
  const cfgNotListed = cfgDerived === undefined || cfgDerived.rowsNotListed === 0 ? '' : `<p>${escape(`${counted(cfgDerived.rowsNotListed, 'more configuration-default row is', 'more configuration-default rows are')} counted in the table and not listed.`)}</p>`;
  const cmdNotListed = cmdDerived === undefined || cmdDerived.rowsNotListed === 0 ? '' : `<p>${escape(`${counted(cmdDerived.rowsNotListed, 'more command-or-flag row is', 'more command-or-flag rows are')} counted in the table and not listed.`)}</p>`;
  const files = `<h2>Files not read</h2><ul class="docs-and-code-unknown" style="overflow-wrap:anywhere">${(unknownFiles(d.files, d.unknown, 'names') + (c.read ? unknownFiles(c.files, c.unknown, 'holds') : '')) || '<li>Every candidate not left out or set apart was read.</li>'}</ul>`;

  return `${open}${note}${coverage}${classes}<h2>Per document</h2>${perDoc}${floor}${configUnknownBlock}${configFloor}${cmdUnknownBlock}${cmdFloor}`
    + `${disagreesSection()}`
    + `${codeOnlySection()}`
    + `${docOnlySection()}`
    + `${unknownSection()}`
    + `${agreesSection()}`
    + `${resolvesSection()}${notListed}${cfgNotListed}${cmdNotListed}${files}</section>`;
}

/** `machine.json`'s `docsAndCode` member: the page and the member as the render derived it. */
export const docsAndCodeMachine = (member: LocalDocsAndCode): unknown => ({ page: DOCS_AND_CODE_PAGE.path, ...member });
