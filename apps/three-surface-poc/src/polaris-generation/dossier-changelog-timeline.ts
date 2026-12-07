import type { LocalChangelogEntry, LocalChangelogFile, LocalChangelogRationaleCard, LocalChangelogTimeline, LocalChangelogTimelineFile } from '@syzygy/polaris-generation-core/live';
import { DOSSIER_STYLE as tokens } from './dossier-style-tokens.js';
import { escapeHtml as escape } from './draft-preview.js';

/** The release timeline reference page (REQ-polaris-generation-034 version 2.61, syzygy-5dhm.47): the version headings recognizer
 * `changelog-heading` v1 read in the admitted changelog and release-notes files of the pinned tree, one ordered list per file in the file's
 * own order, each entry with its version, its date as written and its quoted heading, and the files whose timeline is Unknown. Every entry
 * is Observed and carries its label and evidence in the DOM text; no entry says a version was released. Long paths and headings wrap, so
 * the page fits a 390-pixel screen. Pure; no script. */

export const CHANGELOG_TIMELINE_PAGE = { path: 'reference/timeline.html', title: 'Release timeline' } as const;

/** The page's legend: the same view switch as a map page's, so a sighted reader can open the evidence view. */
export const CHANGELOG_TIMELINE_LEGEND = '<aside class="reading-legend" aria-label="How to read this page"><p class="view-switch"><a href="#evidence-view">Show the evidence view</a> · <a href="#content">Back to the reading view</a></p><span id="evidence-view"></span><ul>'
  + '<li><span class="derived-mark">Derived by Syzygy</span> marks a heading Syzygy read in a changelog file; the evidence view shows its label, Observed, and the file, line and blob it comes from.</li>'
  + '<li><span class="not-established">Not established.</span> introduces an Unknown statement, whose reason follows in words.</li>'
  + '</ul></aside>';

const WRAP = ' style="overflow-wrap:anywhere"';
const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const FORM_WORDS: Readonly<Record<string, string>> = { markdown: 'Markdown', rst: 'reStructuredText', text: 'plain text' };

/** RFC2-24's reason for each file `unknownReason`, as the rough-edges page gives it; a reason this version does not name refuses the page. */
const UNKNOWN_REASON: Readonly<Record<string, string>> = {
  'denied-path': 'excluded-content', 'unknown-extraction-class': 'excluded-content', 'not-utf8-text': 'excluded-content', 'secret-detector-match': 'excluded-content',
  'active-content': 'excluded-content', 'redacted-body': 'excluded-content', 'class-not-consented': 'unconsented-source-or-provider',
  'object-read-refused': 'source-uncaptured-or-unreachable', 'path-not-citable': 'mapping-coverage-absent', 'symbolic-link': 'mapping-coverage-absent',
  'over-read-limit': 'mapping-coverage-absent', 'too-large': 'mapping-coverage-absent', 'no-version-heading': 'mapping-coverage-absent',
};
function unknownReasonOf(file: LocalChangelogFile): string {
  const key = file.unknownReason ?? '';
  if (!Object.hasOwn(UNKNOWN_REASON, key)) throw new Error('release timeline: a file reason this version does not name');
  return UNKNOWN_REASON[key]!;
}

/** The entry's date in words: a calendar date as a `time` element, a written date that is none as written, or undated. */
function dateWords(entry: LocalChangelogEntry): string {
  if (entry.date !== null) return `dated <time datetime="${escape(entry.date)}">${escape(entry.date)}</time>`;
  if (entry.writtenDate !== null) return escape(`dated ${entry.writtenDate} as written, which is no calendar date`);
  return 'undated';
}

function entryItem(entry: LocalChangelogEntry, file: LocalChangelogTimelineFile, revision: string): string {
  return `<li data-release-id="${escape(entry.id)}" data-epistemic="observed" data-release-version="${escape(entry.version)}" data-release-line="${entry.line}"${WRAP}>`
    + `<strong>${escape(entry.version)}</strong>, ${dateWords(entry)}, ${escape(`heading at line ${entry.line}:`)} <q>${escape(entry.quote)}</q> <span class="derived-mark">Derived by Syzygy</span>`
    + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; line ${entry.line} of ${file.path}, blob ${file.blob}, quoted exactly but for its leading and trailing spaces and tabs and, on line 1, a byte-order mark; read by Syzygy by rule changelog-heading version 1 at revision ${revision}.`)}</span></li>`;
}

function timelineOf(file: LocalChangelogTimelineFile, revision: string): string {
  const span = file.earliest === null ? '' : file.earliest === file.latest ? `, on ${file.earliest}` : `, from ${file.earliest} to ${file.latest}`;
  const summary = `${counted(file.entries, 'version heading', 'version headings')}, read as ${FORM_WORDS[file.form] ?? file.form}; ${file.dated} with a calendar date${span}. Listed in the file's order, which this page does not reorder.`;
  const notListed = file.entriesNotListed === 0 ? '' : `<p>${escape(`${counted(file.entriesNotListed, 'more entry of this file is', 'more entries of this file are')} counted and not listed.`)}</p>`;
  const refused = file.valuesLeftOut === 0 ? ''
    : `<p class="release-timeline-refused" data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> ${escape(`${counted(file.valuesLeftOut, 'more version heading of this file is', 'more version headings of this file are')} left out because the value checks refuse its heading, so this timeline is not every version heading the file writes.`)}</p>`;
  return `<h2 data-release-file="${escape(file.path)}"${WRAP}>${escape(file.path)}</h2><p class="map-coverage" data-epistemic="observed">${escape(summary)}</p>`
    + (file.listed.length === 0 ? '' : `<ol class="release-timeline">${file.listed.map(entry => entryItem(entry, file, revision)).join('')}</ol>`) + notListed + refused;
}

/** Page-local CSS for dated rationale cards, emitted only on `reference/timeline.html` when cards are present. */
export const RATIONALE_CARDS_CSS = `.rationale-cards{margin:${tokens.spacing.panelGap} ${tokens.spacing.none}}.rationale-card-list{list-style:none;padding:${tokens.spacing.none};display:grid;gap:${tokens.spacing.medium}}`
  + `.rationale-card{background:var(--accent-tint);border:${tokens.line.hairline} solid var(--line);border-left:${tokens.line.emphasis} solid var(--accent);border-radius:${tokens.radius.panel};padding:${tokens.spacing.medium} ${tokens.spacing.standard}}`
  + `.rationale-card-head{display:flex;flex-wrap:wrap;gap:${tokens.spacing.small};align-items:baseline;margin:${tokens.spacing.none} ${tokens.spacing.none} ${tokens.spacing.labelGap}}.rationale-card-quote{margin:${tokens.spacing.none} ${tokens.spacing.none} ${tokens.spacing.labelGap}}.rationale-card-loc{margin:${tokens.spacing.none};font-size:${tokens.type.compact};color:var(--muted)}`;

function rationaleCardItem(
  card: LocalChangelogRationaleCard,
  revision: string,
  linkFor?: (filePath: string, line: number) => string | undefined,
): string {
  const target = linkFor?.(card.path, card.line);
  const loc = target === undefined
    ? `<code>${escape(`${card.path}:${card.line}`)}</code>`
    : `<a href="${escape(target)}"><code>${escape(`${card.path}:${card.line}`)}</code></a>`;
  return `<li id="rationale-${escape(card.id)}" class="rationale-card" data-rationale-id="${escape(card.id)}" data-release-id="${escape(card.releaseId)}" data-rationale-date="${escape(card.date)}" data-rationale-path="${escape(card.path)}" data-rationale-line="${card.line}" data-epistemic="observed"${WRAP}>`
    + `<p class="rationale-card-head"><time datetime="${escape(card.date)}">${escape(card.date)}</time> · <strong>${escape(card.version)}</strong> <span class="derived-mark">Derived by Syzygy</span></p>`
    + `<p class="rationale-card-quote"><q>${escape(card.quote)}</q></p>`
    + `<p class="rationale-card-loc">${loc}</p>`
    + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; line ${card.line} of ${card.path}, blob ${card.blob}, quoted but for leading and trailing spaces and tabs and one leading list marker; read by Syzygy by rule changelog-rationale version 1 at revision ${revision}.`)}</span></li>`;
}

function rationaleCardsSection(
  member: Extract<LocalChangelogTimeline, { state: 'derived' }>,
  revision: string,
  linkFor?: (filePath: string, line: number) => string | undefined,
): string {
  const cards = member.rationaleCards ?? [];
  const refusedCount = member.rationaleValuesLeftOut ?? 0;
  if (cards.length === 0 && refusedCount === 0) return '';
  const list = cards.length === 0 ? '' : `<ol class="rationale-card-list">${cards.map(card => rationaleCardItem(card, revision, linkFor)).join('')}</ol>`;
  const more = (member.rationaleCardsNotListed ?? 0) === 0 ? ''
    : `<p>${escape(`${counted(member.rationaleCardsNotListed!, 'more dated rationale entry is', 'more dated rationale entries are')} counted and not listed.`)}</p>`;
  const refused = refusedCount === 0 ? ''
    : `<p class="rationale-cards-refused" data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> ${escape(`${counted(refusedCount, 'dated rationale line is', 'dated rationale lines are')} left out because the value checks refuse it, so these cards are not every rationale line the admitted changelog entries write.`)}</p>`;
  return `<section id="how-it-got-here" class="rationale-cards" aria-label="How it got here" data-rationale-rule="changelog-rationale" data-rationale-rule-version="1">`
    + `<h2>How it got here</h2>`
    + `<p class="map-coverage" data-epistemic="observed">${escape(`${counted(cards.length, 'dated rationale card', 'dated rationale cards')} extracted by rule changelog-rationale version 1 from dated changelog entries that state a reason.`)}</p>`
    + `${list}${more}${refused}</section>`;
}

/** The page's main content: its section, from the member and the revision of the derived record the render holds. */
export function changelogTimelinePage(
  member: LocalChangelogTimeline,
  revision: string,
  linkFor?: (filePath: string, line: number) => string | undefined,
): string {
  const open = `<section id="release-timeline" data-reading-level="1" data-topics=""><h1>${CHANGELOG_TIMELINE_PAGE.title}</h1>`;
  if (member.state !== 'derived') {
    return `${open}<p class="derived-unknown" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable"><span class="not-established">Not established.</span> ${escape(`Which versions the changelog files at revision ${revision} name is Unknown at this render: the pinned tree could not be listed.`)}</p></section>`;
  }
  const r = member.recognizer;
  const hasRationales = (member.rationaleCards?.length ?? 0) > 0 || (member.rationaleValuesLeftOut ?? 0) > 0;
  const bodyReadClause = hasRationales
    ? 'the lines under a dated heading are read only by rule changelog-rationale version 1 for the "How it got here" cards below.'
    : 'the lines under a heading are not read.';
  const note = `<p class="map-note">${escape(`Computed by Syzygy at this render from the changelog and release-notes files of the tree at revision ${revision} that the bound screening policy ${member.screeningPolicy.policyId} ${member.screeningPolicy.policyVersion} admits, read by rule ${r.rule} version ${r.ruleVersion}. `
    + 'A file is a candidate by its name, CHANGELOG, CHANGES, HISTORY, NEWS, RELEASES, RELEASE-NOTES, RELEASE_NOTES or RELEASENOTES in any case, and is read as Markdown, reStructuredText or plain text by its extension. '
    + `An entry is a heading whose whole text names a version, with or without a date; ${bodyReadClause} Each heading is quoted from the file, and each file's entries keep its order. `
    + 'A heading naming another product\'s version, such as a sub-heading `Django 4.2` under a release, is read as an entry too. '
    + 'An entry says what the file writes, never that the version was released, or released on that date: no tag, commit or registry is read.')}</p>`;
  const clauses = [
    `${r.rule}: ${counted(r.candidates, 'candidate file', 'candidate files')}; ${r.observed} Observed, ${r.unknown} Unknown with no entry taken; ${r.secretPathsLeftOut} left out and not named, because a secret detector matches their path; ${r.setApart} set apart as vendored or generated paths; ${counted(r.valuesLeftOut, 'entry', 'entries')} left out because the value checks refuse its heading; ${counted(r.entries, 'entry', 'entries')}.`,
    ...(r.filesNotListed === 0 ? [] : [`${counted(r.filesNotListed, 'file', 'files')} counted and not listed.`]),
  ];
  const coverage = `<p class="map-coverage" data-epistemic="observed">${escape(clauses.join(' '))}</p>`;
  const unread = r.unknown + r.secretPathsLeftOut;
  const floorSentences = [
    ...(unread === 0 ? [] : [`What ${counted(unread, 'candidate file whose timeline is Unknown or left out writes', 'candidate files whose timeline is Unknown or left out write')} is in no timeline here, so these timelines are not every release note the tree holds.`]),
    ...(r.valuesLeftOut === 0 ? [] : [`${counted(r.valuesLeftOut, 'version heading the value checks refuse is', 'version headings the value checks refuse are')} in no timeline here, so a timeline may not hold every version heading its file writes.`]),
  ];
  const floor = floorSentences.length === 0 ? ''
    : `<p class="release-timeline-floor" data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> ${escape(floorSentences.join(' '))}</p>`;
  const none = r.valuesLeftOut === 0 ? 'No changelog file gave an entry, so no timeline is shown.' : 'No changelog file gave an entry the value checks admit, so no timeline is shown.';
  const timelines = member.timelines.length === 0 ? `<p>${none}</p>` : member.timelines.map(file => timelineOf(file, revision)).join('');

  const unknownFiles = r.files.filter(file => file.epistemic === 'unknown');
  const unknownNotListed = r.unknown - unknownFiles.length;
  const unknownItems = unknownFiles.map(file => `<li data-epistemic="unknown" data-unknown-reason="${unknownReasonOf(file)}" data-release-path="${escape(file.path)}" data-release-file-reason="${escape(file.unknownReason ?? '')}"${WRAP}><span class="not-established">Not established.</span> ${escape(`${file.path}: which versions it names is Unknown (${file.unknownReason ?? ''}).`)}</li>`).join('')
    + (unknownNotListed === 0 ? '' : `<li>${escape(`${counted(unknownNotListed, 'more file whose timeline is Unknown is', 'more files whose timeline is Unknown are')} counted and not listed.`)}</li>`);
  const unknown = `<h2>Files whose timeline is Unknown</h2><ul class="release-timeline-unknown">${unknownItems === '' ? `<li>${r.candidates === 0 ? 'No candidate file.' : 'Every candidate file not left out or set apart was read for headings.'}</li>` : unknownItems}</ul>`;

  const rationales = rationaleCardsSection(member, revision, linkFor);
  return `${open}${note}${coverage}${floor}${rationales}${timelines}${unknown}</section>`;
}

/** `machine.json`'s `changelogTimeline` member: the page and the member as the render derived it. */
export const changelogTimelineMachine = (member: LocalChangelogTimeline): unknown => ({ page: CHANGELOG_TIMELINE_PAGE.path, ...member });
