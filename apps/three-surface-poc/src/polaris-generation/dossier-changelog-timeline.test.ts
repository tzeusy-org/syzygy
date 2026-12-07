import { describe, expect, it } from 'vitest';
import { generationAnchorId, gitBlobObjectId } from '@syzygy/polaris-generation-core';
import type { LocalChangelogTimeline, LocalDerivedStructure } from '@syzygy/polaris-generation-core/live';
import { READING_SOURCE, readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

// syzygy-5dhm.47 (REQ-polaris-generation-034 version 2.61): the release timeline reference page and its machine member. Inputs are built
// here; every expected string and count is a literal written from the requirement's words before the renderer ran.

const REV = 'c'.repeat(40);
const BLOB = 'b'.repeat(40);
const POLICY = { policyId: 'POLARIS-DOSSIER-SCREENING-POLICY', policyVersion: '2.0.0', sha256: 'a'.repeat(64) };
const PAGE = 'reference/timeline.html';

const DERIVED: LocalDerivedStructure = {
  state: 'derived', revision: REV, recordRevision: REV, capturedAt: '2026-11-22T09:30:00.000Z', recordText: '{}\n', sha256: 'd'.repeat(64), currencyPolicy: null, unitsNotListed: 0,
  facts: [{ id: '_tree-root', fact: 'tree-root', rule: 'top-level-unit', ruleVersion: 1, epistemic: 'observed', unknownReason: null, path: '.', count: 1, to: null }],
  tree: { files: 1, rootFiles: 1, unitsListed: 0, unitFiles: 0, unitsNotListed: 0, secretPathsLeftOut: 0, submodules: 0 }, countsMatch: true,
};
const MEMBER: LocalChangelogTimeline = {
  format: 'polaris-dossier-changelog-timeline/1', state: 'derived', screeningPolicy: POLICY,
  recognizer: {
    rule: 'changelog-heading', ruleVersion: 1, label: 'observed', candidates: 4, secretPathsLeftOut: 0, setApart: 1, observed: 2, unknown: 1, valuesLeftOut: 0, entries: 4,
    files: [
      { path: 'CHANGELOG.md', form: 'markdown', epistemic: 'observed', unknownReason: null, entries: 3, valuesLeftOut: 0 },
      { path: 'docs/HISTORY.rst', form: 'rst', epistemic: 'observed', unknownReason: null, entries: 1, valuesLeftOut: 0 },
      { path: 'pkg/CHANGES.txt', form: 'text', epistemic: 'unknown', unknownReason: 'no-version-heading', entries: null, valuesLeftOut: null },
    ],
    filesNotListed: 0,
  },
  timelines: [
    {
      path: 'CHANGELOG.md', form: 'markdown', blob: BLOB, entries: 3, dated: 2, earliest: '2017-06-20', latest: '2019-02-15', entriesNotListed: 0, valuesLeftOut: 0,
      listed: [
        { id: '_release-1', version: '1.1.0', writtenDate: '2019-02-15', date: '2019-02-15', line: 5, quote: '## [1.1.0] - 2019-02-15 <b>', epistemic: 'observed' },
        { id: '_release-2', version: '1.0.1', writtenDate: '2018-13-01', date: null, line: 9, quote: '## 1.0.1 - 2018-13-01', epistemic: 'observed' },
        { id: '_release-3', version: '1.0.0', writtenDate: '2017-06-20', date: '2017-06-20', line: 12, quote: '## [1.0.0](https://github.com/o/r/compare/v0.9.0...v1.0.0) (2017-06-20)', epistemic: 'observed' },
      ],
    },
    {
      path: 'docs/HISTORY.rst', form: 'rst', blob: BLOB, entries: 1, dated: 0, earliest: null, latest: null, entriesNotListed: 0, valuesLeftOut: 0,
      listed: [{ id: '_release-4', version: '0.9', writtenDate: null, date: null, line: 4, quote: 'Version 0.9', epistemic: 'observed' }],
    },
  ],
};
const site = (changelogTimeline: LocalChangelogTimeline | undefined, structure: LocalDerivedStructure | null = DERIVED) => {
  const input = readingInput();
  return renderLocalDossier({ ...input, local: { ...input.local, ...(structure === null ? {} : { derivedStructure: structure }), ...(changelogTimeline === undefined ? {} : { changelogTimeline }) } }).files;
};

describe('the release timeline reference page (version 2.61)', () => {
  it('renders one ordered timeline per file with each entry\'s version, date, quoted heading and evidence, and the Unknown files', () => {
    const page = site(MEMBER).get(PAGE)!;
    expect(page).toContain('<section id="release-timeline" data-reading-level="1" data-topics=""><h1>Release timeline</h1>');
    expect(page).toContain('<h2 data-release-file="CHANGELOG.md" style="overflow-wrap:anywhere">CHANGELOG.md</h2><p class="map-coverage" data-epistemic="observed">3 version headings, read as Markdown; 2 with a calendar date, from 2017-06-20 to 2019-02-15. Listed in the file&#39;s order, which this page does not reorder.</p><ol class="release-timeline">');
    expect(page).toContain('<li data-release-id="_release-1" data-epistemic="observed" data-release-version="1.1.0" data-release-line="5" style="overflow-wrap:anywhere">'
      + '<strong>1.1.0</strong>, dated <time datetime="2019-02-15">2019-02-15</time>, heading at line 5: <q>## [1.1.0] - 2019-02-15 &lt;b&gt;</q> <span class="derived-mark">Derived by Syzygy</span>'
      + `<span class="visually-hidden ev"> Evidence: label Observed; line 5 of CHANGELOG.md, blob ${BLOB}, quoted exactly but for its leading and trailing spaces and tabs and, on line 1, a byte-order mark; read by Syzygy by rule changelog-heading version 1 at revision ${REV}.</span></li>`);
    expect(page).not.toContain('<b>');
    expect(page).toContain('<strong>1.0.1</strong>, dated 2018-13-01 as written, which is no calendar date, heading at line 9:');
    expect(page).toContain('<strong>0.9</strong>, undated, heading at line 4: <q>Version 0.9</q>');
    expect(page).toContain('1 version heading, read as reStructuredText; 0 with a calendar date. Listed');
    // The three entries of CHANGELOG.md keep the file's order, never a date order.
    expect(page.indexOf('_release-1')).toBeLessThan(page.indexOf('_release-2'));
    expect(page.indexOf('_release-2')).toBeLessThan(page.indexOf('_release-3'));
    expect(page).toContain('changelog-heading: 4 candidate files; 2 Observed, 1 Unknown with no entry taken; 0 left out and not named, because a secret detector matches their path; 1 set apart as vendored or generated paths; 0 entries left out because the value checks refuse its heading; 4 entries.');
    expect(page).toContain('<p class="release-timeline-floor" data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> What 1 candidate file whose timeline is Unknown or left out writes is in no timeline here, so these timelines are not every release note the tree holds.</p>');
    expect(page).toContain('<li data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent" data-release-path="pkg/CHANGES.txt" data-release-file-reason="no-version-heading" style="overflow-wrap:anywhere"><span class="not-established">Not established.</span> pkg/CHANGES.txt: which versions it names is Unknown (no-version-heading).</li>');
    expect(page).toContain('never that the version was released, or released on that date: no tag, commit or registry is read.');
    expect(page).toContain('A file is a candidate by its name, CHANGELOG, CHANGES, HISTORY, NEWS, RELEASES, RELEASE-NOTES, RELEASE_NOTES or RELEASENOTES in any case,');
    expect(page).toContain('A heading naming another product&#39;s version, such as a sub-heading `Django 4.2` under a release, is read as an entry too.');
    expect(page).not.toContain('release-timeline-refused');
    expect(page).toContain('Show the evidence view');
    expect(page).not.toContain('<script');
    expect(page).not.toContain('href="https://');
  });

  it('links the page from the persistent navigation after the rough-edges and docs-and-code pages, and names the member in the machine view', () => {
    const files = site(MEMBER);
    expect(files.get('index.html')).toContain(`<li><a href="sources/index.html">Sources</a></li><li><a href="${PAGE}">Release timeline</a></li>`);
    const input = readingInput();
    const roughEdges = { format: 'polaris-dossier-rough-edges/1', state: 'unknown', why: 'the pinned tree could not be listed (corrupt-object)' } as const;
    const both = renderLocalDossier({ ...input, local: { ...input.local, derivedStructure: DERIVED, roughEdges, changelogTimeline: MEMBER } }).files;
    expect(both.get('index.html')).toContain(`<li><a href="reference/rough-edges.html">Rough edges</a></li><li><a href="${PAGE}">Release timeline</a></li>`);
    const docsAndCode = { format: 'polaris-dossier-docs-and-code/1', state: 'unknown', why: 'the pinned tree could not be listed (corrupt-object)' } as const;
    const three = renderLocalDossier({ ...input, local: { ...input.local, derivedStructure: DERIVED, roughEdges, docsAndCode, changelogTimeline: MEMBER } }).files;
    expect(three.get('index.html')).toContain(`<li><a href="reference/rough-edges.html">Rough edges</a></li><li><a href="reference/docs-and-code.html">Docs and code</a></li><li><a href="${PAGE}">Release timeline</a></li>`);
    const machine = JSON.parse(files.get('machine.json')!) as { changelogTimeline: { page: string; state: string; timelines: unknown[] } };
    expect([machine.changelogTimeline.page, machine.changelogTimeline.state, machine.changelogTimeline.timelines.length]).toEqual([PAGE, 'derived', 2]);
  });

  it('says so when no file gave an entry, and when every candidate was read', () => {
    if (MEMBER.state !== 'derived') throw new Error('fixture');
    const none = { ...MEMBER, recognizer: { ...MEMBER.recognizer, candidates: 0, setApart: 0, observed: 0, unknown: 0, entries: 0, files: [] }, timelines: [] };
    const page = site(none).get(PAGE)!;
    expect(page).toContain('<p>No changelog file gave an entry, so no timeline is shown.</p>');
    expect(page).toContain('<ul class="release-timeline-unknown"><li>No candidate file.</li></ul>');
    expect(page).not.toContain('release-timeline-floor');
    const secretOnly = site({ ...none, recognizer: { ...none.recognizer, candidates: 2, secretPathsLeftOut: 2 } }).get(PAGE)!;
    expect(secretOnly).toContain('What 2 candidate files whose timeline is Unknown or left out write is in no timeline here');
  });

  it('states in words that headings the value checks refuse are in no timeline, on the file and on the floor', () => {
    if (MEMBER.state !== 'derived') throw new Error('fixture');
    const [md, rst] = MEMBER.timelines;
    const refused = { ...MEMBER, recognizer: { ...MEMBER.recognizer, unknown: 0, valuesLeftOut: 2, files: MEMBER.recognizer.files.slice(0, 2).map((f, i) => ({ ...f, valuesLeftOut: i === 0 ? 2 : 0 })) },
      timelines: [{ ...md!, valuesLeftOut: 2 }, rst!] };
    const page = site(refused).get(PAGE)!;
    expect(page).toContain('</ol><p class="release-timeline-refused" data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> 2 more version headings of this file are left out because the value checks refuse its heading, so this timeline is not every version heading the file writes.</p><h2 data-release-file="docs/HISTORY.rst"');
    expect(page.match(/release-timeline-refused/gu)).toHaveLength(1);
    expect(page).toContain('<p class="release-timeline-floor" data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> 2 version headings the value checks refuse are in no timeline here, so a timeline may not hold every version heading its file writes.</p>');
    const allRefused = { ...refused, recognizer: { ...refused.recognizer, candidates: 1, setApart: 0, observed: 1, entries: 0, valuesLeftOut: 1, files: [{ ...refused.recognizer.files[0]!, entries: 0, valuesLeftOut: 1 }] }, timelines: [] };
    const none = site(allRefused).get(PAGE)!;
    expect(none).toContain('<p>No changelog file gave an entry the value checks admit, so no timeline is shown.</p>');
    expect(none).toContain('Not established.</span> 1 version heading the value checks refuse is in no timeline here');
    expect(none).not.toContain('No changelog file gave an entry, so');
  });

  it('states the member Unknown in words when the tree could not be listed', () => {
    const page = site({ format: 'polaris-dossier-changelog-timeline/1', state: 'unknown', why: 'the pinned tree could not be listed (corrupt-object)' }).get(PAGE)!;
    expect(page).toContain(`<p class="derived-unknown" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable"><span class="not-established">Not established.</span> Which versions the changelog files at revision ${REV} name is Unknown at this render: the pinned tree could not be listed.</p>`);
  });

  it('renders dated How it got here rationale cards when rationaleCards are present, escapes HTML, and emits no script (version 2.110)', () => {
    if (MEMBER.state !== 'derived') throw new Error('fixture');
    const withRationales = {
      ...MEMBER,
      rationaleCards: [
        {
          id: '_rationale-1', releaseId: '_release-1', version: '2.0.0', date: '2024-03-01',
          path: 'CHANGELOG.md', line: 6, blob: 'b'.repeat(40),
          quote: 'Why: replaced <legacy> & old queue to prevent OOM', epistemic: 'observed' as const,
        },
      ],
    };
    const page = site(withRationales).get(PAGE)!;
    expect(page).toContain('<section id="how-it-got-here" class="rationale-cards" aria-label="How it got here" data-rationale-rule="changelog-rationale" data-rationale-rule-version="1">');
    expect(page).toContain('data-rationale-id="_rationale-1"');
    expect(page).toContain('data-rationale-date="2024-03-01"');
    expect(page).toContain('<time datetime="2024-03-01">2024-03-01</time>');
    expect(page).toContain('Why: replaced &lt;legacy&gt; &amp; old queue to prevent OOM');
    expect(page).toContain('<code>CHANGELOG.md:6</code>');
    expect(page).toContain('quoted but for leading and trailing spaces and tabs and one leading list marker; read by Syzygy by rule changelog-rationale version 1');
    expect(page).toContain('the lines under a dated heading are read only by rule changelog-rationale version 1 for the &quot;How it got here&quot; cards below.');
    expect(page).not.toContain('<script');
    // Without rationaleCards, #how-it-got-here is omitted and the note stays unchanged.
    const plain = site(MEMBER).get(PAGE)!;
    expect(plain).not.toContain('id="how-it-got-here"');
    expect(plain).toContain('the lines under a heading are not read.');

    // Refused rationale lines render inside #how-it-got-here without attributing them to refused version headings.
    const withRefusedRationales = { ...MEMBER, rationaleValuesLeftOut: 2 };
    const refusedPage = site(withRefusedRationales).get(PAGE)!;
    expect(refusedPage).toContain('id="how-it-got-here"');
    expect(refusedPage).toContain('class="rationale-cards-refused"');
    expect(refusedPage).toContain('2 dated rationale lines are left out because the value checks refuse it');
    expect(refusedPage).not.toContain('release-timeline-refused');
    expect(refusedPage).not.toContain('version headings the value checks refuse');
  });

  it('links rationale cards to the exact segmented source leaf holding the line and renders plain code when no leaf holds the line (Finding #3)', () => {
    if (MEMBER.state !== 'derived') throw new Error('fixture');
    const input = readingInput();
    const body = '## [2.0.0] - 2024-03-01\n- Why: seg0 reason\n\n## [1.0.0] - 2023-01-01\n- Why: seg1 reason\n';
    const bytes = Buffer.from(body);
    const splitAt = Buffer.from('## [2.0.0] - 2024-03-01\n- Why: seg0 reason\n\n').length;
    const base = { ...READING_SOURCE, path: 'CHANGELOG.md', objectId: gitBlobObjectId(body) };
    const seg0 = {
      ...base, sourceId: 'src-aaaaaaaaaaaaaaaaaaaaaaaa', body: bytes.subarray(0, splitAt).toString('utf8'),
      segment: { index: 0, count: 2, start: 0, end: splitAt, blobBytes: bytes.length },
      spans: [{ anchorId: generationAnchorId(base, 0, splitAt), start: 0, end: splitAt, text: bytes.subarray(0, splitAt).toString('utf8') }],
    };
    const seg1 = {
      ...base, sourceId: 'src-bbbbbbbbbbbbbbbbbbbbbbbb', body: bytes.subarray(splitAt).toString('utf8'),
      segment: { index: 1, count: 2, start: splitAt, end: bytes.length, blobBytes: bytes.length },
      spans: [{ anchorId: generationAnchorId(base, splitAt, bytes.length), start: 0, end: bytes.length - splitAt, text: bytes.subarray(splitAt).toString('utf8') }],
    };
    const anchor = input.local.sourceAnchors.get(READING_SOURCE.sourceId)!;
    const sourceAnchors = new Map([
      ...input.local.sourceAnchors,
      [seg0.sourceId, { ...anchor, pathLabel: seg0.path }],
      [seg1.sourceId, { ...anchor, pathLabel: seg1.path }],
    ]);
    const member: LocalChangelogTimeline = {
      ...MEMBER,
      rationaleCards: [
        { id: '_rationale-1', releaseId: '_release-1', version: '2.0.0', date: '2024-03-01', path: 'CHANGELOG.md', line: 2, blob: BLOB, quote: 'Why: seg0 reason', epistemic: 'observed' },
        { id: '_rationale-2', releaseId: '_release-1', version: '1.0.0', date: '2023-01-01', path: 'CHANGELOG.md', line: 5, blob: BLOB, quote: 'Why: seg1 reason', epistemic: 'observed' },
        { id: '_rationale-3', releaseId: '_release-1', version: '1.0.0', date: '2023-01-01', path: 'CHANGELOG.md', line: 99, blob: BLOB, quote: 'Why: missing line', epistemic: 'observed' },
      ],
    };
    const rendered = renderLocalDossier({
      sources: [...input.sources, seg0, seg1],
      local: { ...input.local, sourceAnchors, derivedStructure: DERIVED, changelogTimeline: member },
    });
    const page = rendered.files.get(PAGE)!;
    const machine = JSON.parse(rendered.files.get('machine.json')!) as { sources: { sourceId: string; page: string }[] };
    const seg0Route = machine.sources.find(s => s.sourceId === seg0.sourceId)?.page;
    const seg1Route = machine.sources.find(s => s.sourceId === seg1.sourceId)?.page;
    expect(seg0Route).toBeDefined();
    expect(seg1Route).toBeDefined();
    expect(page).toContain(`href="../${seg0Route}#L2"`);
    expect(page).toContain(`href="../${seg1Route}#L5"`);
    expect(page).toContain('<p class="rationale-card-loc"><code>CHANGELOG.md:99</code></p>');
    expect(page).not.toContain('#L99');
  });

  it('refuses a file reason this version does not name', () => {
    if (MEMBER.state !== 'derived') throw new Error('fixture');
    const odd = { ...MEMBER, recognizer: { ...MEMBER.recognizer, files: [{ ...MEMBER.recognizer.files[2]!, unknownReason: 'unparsed' }] } };
    expect(() => site(odd)).toThrow('a file reason this version does not name');
  });

  it('renders no page, link or member without the timeline member or a derived record, keeping those sites\' bytes', () => {
    const before = site(undefined);
    for (const files of [before, site(MEMBER, null)]) {
      expect(files.has(PAGE)).toBe(false);
      for (const [, text] of files) expect(text).not.toMatch(/reference\/timeline|changelogTimeline|Release timeline/u);
    }
    expect([...site(undefined)]).toEqual([...before]);
  });
});
