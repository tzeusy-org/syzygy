// The shell's own statements about a run's source (PEX-REQ-001): the site states the pinned commit and the count of excluded
// items in each of the three classes. These are the shell's, not authored content, and they are the only statements on the
// page. A count the run never established (it stopped before it read the source) is Unknown with the reason, never zero; a
// commit it never resolved is the same. The page is static and inert: no script or external reference.
import { escapeHtml, SHELL_STYLESHEET, wrappingText } from './shell-markup.js';
import { authorshipStatement } from './publication.js';
import { exclusionCounts } from './source-preparation.js';
import { EXCLUSION_CLASSES, isUnknown, type Unknown } from './vocabulary.js';
import type { RunRecord } from './run-record.js';
import { disclosureRoute } from './disclosure.js';
import { entry, own } from './keyed.js';

/** Where the page sits under `site/`. */
export const SOURCE_PAGE = 'source.html';

/** The candidate a page of the site belongs to: the one named, else the kept one. */
const shownCandidate = (record: RunRecord, identity?: string) =>
  record.candidates.find((entry) => entry.identity === (identity ?? record.keptCandidate));

/** The source page of a run's site, for `candidate` (a staged candidate's site) or else the kept candidate. */
export function renderSourcePage(record: RunRecord, candidate?: string): string {
  return sourcePage(record, shownCandidate(record, candidate));
}

function sourcePage(record: RunRecord, candidate: RunRecord['candidates'][number] | undefined): string {
  const text = candidate === undefined ? escapeHtml : wrappingText;
  const unknownText = (value: Unknown): string => `Unknown: ${text(value.unknown)}`;
  const commit = record.subject.commit;
  const commitCell = isUnknown(commit) ? `<span data-pex-unknown="">${unknownText(commit)}</span>` : `<code>${text(commit)}</code>`;
  const counts = isUnknown(record.excluded) ? undefined : exclusionCounts(record.excluded);
  const rows = EXCLUSION_CLASSES.map((name) => {
    const cell = counts === undefined ? unknownText(record.excluded as Unknown) : String(entry(counts, name));
    return `<tr><th scope="row">${name}</th><td data-pex-class="${name}">${cell}</td></tr>`;
  });
  const redacted = isUnknown(record.excluded) ? [] : record.excluded.filter((item) => item.class === 'redacted-span');
  const redactedSection = redacted.length === 0 ? [] : [
    '<section data-pex="redacted-span-files">',
    '<h2>Files admitted with span redaction</h2>',
    '<table>',
    '<caption>Source files admitted with matched lines and guard lines withheld</caption>',
    '<thead><tr><th scope="col">Path</th><th scope="col">Withheld lines</th><th scope="col">Detectors</th></tr></thead>',
    `<tbody>${redacted.map((item) => {
      const count = item.withheldLines === undefined ? 'Unknown' : String(item.withheldLines.length);
      const detectors = item.detectors === undefined || item.detectors.length === 0
        ? 'none'
        : item.detectors.map((id) => `<code>${text(id, 'table')}</code>`).join(', ');
      return `<tr><td><code>${text(item.path, 'table')}</code></td><td>${count}</td><td>${detectors}</td></tr>`;
    }).join('')}</tbody>`,
    '</table>',
    '</section>',
  ];
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<title>The source this explanation reads</title>',
    ...(candidate === undefined ? [] : [`<link rel="stylesheet" href="${SHELL_STYLESHEET}">`]),
    '</head>',
    '<body>',
    disclosureRoute(record.disclosure),
    // A run that published a candidate: this page is one of its site's pages, so it carries the authorship statement too.
    ...(candidate === undefined ? [] : [authorshipStatement(record.recipe.identity, candidate.provider)]),
    '<main>',
    '<h1>The source this explanation reads</h1>',
    `<p>Pinned commit: <span data-pex="pinned-commit">${commitCell}</span></p>`,
    '<table data-pex="exclusion-counts">',
    '<caption>Items excluded from the source, by class</caption>',
    '<thead><tr><th scope="col">Class</th><th scope="col">Items</th></tr></thead>',
    `<tbody>${rows.join('')}</tbody>`,
    '</table>',
    ...redactedSection,
    '</main>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** The run's manifest (`design.md`, "Where an explanation is kept"): source and recipe identity, the kept candidate, and each
 * page with its digest. A run that published no candidate has none and no evidence reference. */
export function renderManifest(record: RunRecord, pages: Readonly<Record<string, string>>): string {
  // The kept candidate, whose site the run published (PEX-REQ-051); its evidence references.
  const candidate = shownCandidate(record);
  const manifest = {
    format: 'polaris-explanation/manifest/1',
    candidate: candidate?.identity ?? null,
    source: { clone: record.subject.clone, commit: record.subject.commit },
    recipe: record.recipe,
    disclosure: record.disclosure,
    pages: Object.keys(pages).sort().map((path) => ({ path, sha256: own(pages, path) })),
    evidenceReferences: candidate?.evidenceReferences ?? [],
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}
