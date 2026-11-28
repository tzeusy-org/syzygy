#!/usr/bin/env python3
"""syzygy-5dhm.47: build REQ-polaris-generation-034 version VERSION (changelog timeline) from the effective predecessor's bytes.

Usage: changelog_timeline_build_spec.py <predecessor spec.md> <predecessor label> <out>
<predecessor label> is the banner's words for the predecessor, for example 'version 2.49 (the imports corroboration, syzygy-3efd.86, A-273)'.
The script replaces the title (line 1) and the banner (the one line starting 'Candidate version '), places three paragraphs immediately
after the docs-and-code page paragraph, eight scenarios immediately after the last scenario (the end of the file), and appends one sentence
to each of the oracle's Observable, Oracle and Falsifier lines. Every other byte is the predecessor's; removing these additions and
restoring the title and banner recovers it. Rebuilding as another version is a re-run with VERSION changed.
"""
import pathlib
import sys

VERSION = '2.47'
TAG = f'polaris-dossier-changelog-timeline-v{VERSION}'

NEW_TITLE = '# Dossier changelog timeline'
ANCHOR = 'Where a render holds both the derived structure and the member, it SHALL publish one reference page, `reference/docs-and-code.html`'

# The heading grammar, verbatim as the code compiles it (`changelog-recognize.ts`), with the date forms written once as DATE.
VERSION_HEADING = (r'^\[?(?:[A-Za-z][A-Za-z0-9_.-]* +)?v?([0-9]+(?:\.[0-9]+){1,3}(?:(?:a|b|rc|\.dev|\.post)[0-9]+)?(?:-[0-9A-Za-z.]+)?'
                   r'(?:\+[0-9A-Za-z.]+)?)\]?(?:\([^()\s]*\))?(?:[ \t]*(?:[-\u2013\u2014/:,][ \t]*)?\(?(DATE)\)?)?(?:[ \t]+\[[A-Za-z -]+\])?$')
MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December'
DATE_FORM = f'[0-9]{{4}}-[0-9]{{2}}-[0-9]{{2}}|(?:{MONTHS}) [0-9]{{1,2}}, [0-9]{{4}}|[0-9]{{1,2}} (?:{MONTHS}) [0-9]{{4}}'
ATX = r'^ {0,3}#{1,6}(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$'
SETEXT = r'^ {0,3}(?:=+|-+)[ \t]*$'

PARAGRAPHS = [
    # The recognizer.
    f'From version {VERSION} each render in the operator-agent mode SHALL also derive a changelog timeline: what recognizer '
    '`changelog-heading` version 1 reads in the changelog and release-notes files of the pinned tree that the bound screening policy '
    'admits. Its candidates are blob entries named by path alone, at any depth: a basename that is, compared without case, one of '
    '`CHANGELOG`, `CHANGES`, `HISTORY`, `NEWS`, `RELEASES`, `RELEASE-NOTES`, `RELEASE_NOTES` and `RELEASENOTES` followed by `.md` or '
    '`.markdown` (read as Markdown), `.rst` (read as reStructuredText), or nothing or `.txt` (read as plain text). Each body is split into '
    'lines under the line rule that ends a line at CRLF, CR or LF, a byte-order mark opening the body being no part of line 1, and its '
    f'headings are the lines its form names. In Markdown they are each ATX heading, a line matching `{ATX}` whose text is the first group, '
    f'and each setext heading, a line not blank and indented at most three spaces, followed by a line matching `{SETEXT}`, whose text is '
    'that line, whatever line comes before it (CommonMark would read a line directly under a paragraph or a list item as that paragraph\'s '
    'continuation, but changelogs write version lines so); neither is read inside a fenced code block, which opens at a line indented at most '
    'three spaces beginning with three or more backticks or tildes (a backtick fence whose info string holds a backtick being no fence) and '
    'runs to a line indented at most three spaces of at least as many of the same character and then only spaces and tabs, or to the end '
    'of the body. In reStructuredText they are each section title: a line that is not blank, opens with neither a space nor a tab and is not '
    'itself an underline, followed by an underline, one ASCII punctuation character (U+0021 to U+002F, U+003A to U+0040, U+005B to U+0060 or '
    'U+007B to U+007E) repeated and then only spaces and tabs, whose length without them is at least that of the title\'s text without '
    'its leading and trailing spaces and tabs. In plain text they are each line that is not blank and opens with neither a space nor a '
    'tab, its text that line less an opening run of one to six `#` and the spaces and tabs after it. A heading is an entry when its text, '
    'without leading and trailing whitespace, matches the ECMAScript regular expression, with the `u` flag, '
    f'`{VERSION_HEADING}`, in which `DATE` stands for `{DATE_FORM}`. The lines under a heading are never read, so an entry is '
    'classified by its heading alone, and a heading naming no version (`Unreleased`, say) is no entry. Each entry is its `version`, the '
    'first group; `writtenDate`, the second group, or null; `date`, that date as `YYYY-MM-DD` where it names a day of the Gregorian '
    'calendar, a month by its English name, and null otherwise; its 1-based `line`; and `quote`, that line without its terminator and its '
    'leading and trailing spaces and tabs. An entry states only that the file writes that heading: never that the version was released, '
    'or released on that date, for no tag, commit or registry is read. The grammar takes one optional word before the version, so a '
    'plain-text line such as `Fixed 1.9`, standing alone, is read as an entry, and so is a Markdown heading at any level naming another '
    'product\'s version (a sub-heading `### Django 4.2` under a release) or standing inside an HTML comment, which this version does not '
    'recognize; each such entry still states only that the file writes that line.',
    # The member.
    'Each candidate takes the disposition, in the order, that the rough-edge markers give theirs, with three differences: the recognizer '
    'reads and lists at most 200 files; a file read and admitted whole that writes no version heading is Unknown `no-version-heading`, '
    'never an empty timeline; and no file is `unparsed`. An entry whose quote the value checks refuse (empty, longer than 256 characters, '
    'holding a control character, a tab among them, or matched by a secret detector) is left out and counted in its file\'s '
    '`valuesLeftOut`, and a file whose every entry is left out stays Observed with `entries` 0 and has no timeline. The render SHALL hold '
    'the result as the member `changelogTimeline`, of format `polaris-dossier-changelog-timeline/1`: `{"format", "state": "derived", '
    '"screeningPolicy", "recognizer", "timelines"}`, or `{"format", "state": "unknown", "why"}` where the pinned tree cannot be listed. '
    '`recognizer` holds the members the rough-edge markers\' recognizer holds, with `entries` in place of `markers`, and each of its file '
    'entries is `{"path", "form", "epistemic", "unknownReason", "entries", "valuesLeftOut"}`, `form` being `markdown`, `rst` or `text`, '
    'the files read listed first and then the others, each in path order. `timelines` holds one `{"path", "form", "blob", "entries", '
    '"dated", "earliest", "latest", "listed", "entriesNotListed", "valuesLeftOut"}` for each file with an entry kept, in order of path, code unit by code '
    'unit: `blob` the object id of the blob read, `entries` every entry kept, `dated` those with a `date`, `earliest` and `latest` the '
    'least and greatest `date` or null, and `listed` its listed entries in the file\'s order, each `{"id", "version", "writtenDate", '
    '"date", "line", "quote", "epistemic": "observed"}`. Across the timelines in that order the first 2000 entries are listed, with the '
    'identities `_release-<k>`, each timeline\'s `entriesNotListed` counts its others, and its `valuesLeftOut` is its file\'s. Every entry and every read file entry is '
    'labelled Observed: the blob at that path and revision holds that heading. The render derives the member itself, as it derives the '
    'rough-edge markers; check does not write it, and no reader takes it from a stored record.',
    # The page and the machine view.
    'Where a render holds both the derived structure and the member, it SHALL publish one reference page, `reference/timeline.html`, '
    'titled `Release timeline`, linked in the reading order and on `contents.html` as the last of the items after the Sources page: after '
    'the computed maps, the test-names page, the rough-edges page and the docs-and-code page where each is published, and opening with a legend of its own: the '
    'view switch a map page\'s legend carries, and what `Derived by Syzygy` and `Not established.` mean there. Its section `<section '
    'id="release-timeline" data-reading-level="1" data-topics="">` holds: a note naming the revision, the bound screening policy, the rule '
    'and its version, the candidate names and the three forms, that a heading naming another product\'s version is read as an entry too, that an entry is a heading whose whole text names a version and that the '
    'lines under it are not read, that each heading is quoted and each file\'s order kept, and that an entry never says a version was '
    'released, or released on that date, because no tag, commit or registry is read; a coverage line giving the candidate files, the files '
    'Observed, the files Unknown, the paths left out because a secret detector matches them, the paths set apart, the entries the '
    'value checks left out, and the entries; where any candidate file is Unknown or left out for its secret path, a `Not established.` '
    'sentence giving the number of both and saying that what they write is in no timeline here, so the timelines shown are not every '
    'release note the tree holds (VIS-2), and where the value checks left any entry out, a sentence in that same paragraph giving their '
    'number and saying that they are in no timeline here, so a timeline may not hold every version heading its file writes; for each timeline, an `<h2>` naming its path, a sentence giving its entries, its form, how many '
    'have a calendar date and, where any does, the earliest and latest, and saying that the entries keep the file\'s order, then an '
    'ordered list of its listed entries, each in Syzygy\'s words `<version>, dated <date>, heading at line <n>:`, the date in a `<time>` '
    'element, or with `dated <written date> as written, which is no calendar date` or `undated` in place of the date, followed by the '
    'heading in a `<q>` element, marked `Derived by Syzygy` and carrying in its DOM text its label Observed, its path, line and blob, the '
    'rule and version and the revision, a sentence counting the timeline\'s entries not listed where there are any, and where its '
    '`valuesLeftOut` is not 0, a `Not established.` sentence giving that number and saying that the timeline is not every version '
    'heading the file writes; where no timeline is held, the sentence `No changelog file gave an entry, so no timeline is shown.`, or, '
    'where the value checks left any entry out, `No changelog file gave an entry the value checks admit, so no timeline is shown.`; and under `<h2>Files whose timeline is '
    'Unknown</h2>` each listed Unknown file, opened by `Not established.`, with its reason and the RFC2-24 reason the rough-edges page '
    'gives that reason, `no-version-heading` taking `mapping-coverage-absent`. No heading or path is a link. Each path heading, entry and '
    'Unknown file wraps anywhere, so the page fits a screen 390 pixels wide with no sideways scroll. Where the member is `unknown` the '
    'section holds only its heading and a `Not established.` sentence saying that which versions the changelog files at that revision name '
    'is Unknown at this render because the pinned tree could not be listed. `machine.json` SHALL carry, outside `reviewStatus`, a member '
    '`changelogTimeline` holding `"page": "reference/timeline.html"` and the member\'s own members exactly. A render without the member or '
    'the derived structure, and every provider-mode render, publishes no such page, link or member, so its bytes are those the replaced '
    'version renders.',
]

SCENARIO_ANCHOR = '\n\nForm: event-response.\n'
SCENARIOS = '''

#### Scenario: Release timelines in three forms

- **WHEN** a run whose statement lists project documentation renders a pinned tree under declared-source policy 2.0.0 holding `CHANGELOG.md` with the lines `# Changelog`, `## [Unreleased]`, `## [1.1.0] - 2019-02-15` (line 5), a list line naming 1.0.1 and `## [1.0.0] - 2017-06-20` (line 8); docs/HISTORY.rst with the title `History` and the section titles `2.0 (June 3, 2010)` (line 4) and `1.9 (2009-13-01)` (line 7); `NEWS` with `Version 3.1` (line 1), an indented line naming 3.0.2 and `3.0.2 / 2021-03-04` (line 3); and `README.md` holding a version heading
- **THEN** the recognizer counts 4 candidates (with pkg/a/CHANGES.txt, of the next scenario), 3 read with entries and 6 entries, and the timelines are `CHANGELOG.md` (markdown; 1.1.0 and 1.0.0, both dated, from 2017-06-20 to 2019-02-15), `NEWS` (text; 3.1 undated, then 3.0.2 dated 2021-03-04) and docs/HISTORY.rst (rst; 2.0 dated 2010-06-03, then 1.9 with `writtenDate` `2009-13-01` and `date` null), listed as `_release-1` to `_release-6` in that order, each Observed with its line and quoted heading
- **AND** no member holds `README.md`, `Unreleased`, the list line or the indented line

#### Scenario: A changelog with no version heading is Unknown

- **WHEN** that tree also holds pkg/a/CHANGES.txt, admitted, whose one line is `Nothing has been released yet.`
- **THEN** its file entry is Unknown `no-version-heading`, it has no timeline, and the page names it under `Files whose timeline is Unknown` with `data-unknown-reason="mapping-coverage-absent"`

#### Scenario: Headings by form, never in a fence or under a heading

- **WHEN** a Markdown changelog holds `## [1.0.0](https://github.com/o/r/compare/v0.9.0...v1.0.0) (2017-06-20)`, `## [0.0.5] - 2014-12-13 [YANKED] ##`, the setext heading `Release 0.0.4` after a blank line, `## 0.5.0 - 2018-01-01` inside a backtick fence, `0.0.3` underlined by dashes directly under a paragraph line, `    ## 0.0.1` indented four spaces and `##0.0.0`; a reStructuredText changelog holds `pytest 8.0.0rc2 (2024-01-17)` over an underline of tildes as long, and `7.4.3 (2023-10-24)` over an underline of five `=`; and a plain-text changelog holds `1.2.3-beta.1+build.5: 2000-02-29`, `## v1.0.0`, `  * Fixed 2.0.1 bug` and `Fixed 1.9 regression`
- **THEN** the entries are 1.0.0, 0.0.5, 0.0.4 and 0.0.3 in the Markdown file; 8.0.0rc2 in the reStructuredText file; and 1.2.3-beta.1+build.5, dated 2000-02-29, and 1.0.0 in the plain-text file

#### Scenario: Changelog files left out, set apart or Unknown

- **WHEN** a tree holds a changelog under a directory a secret detector matches, one under `node_modules/`, one under `dist/`, a symbolic link lib/CHANGELOG.md, src/refused/NEWS.txt whose read the reader refuses, src/bytes/NEWS.txt that is not UTF-8 text, src/secret/NEWS.txt whose body a secret detector matches, and web/NEWS, which the policy does not classify
- **THEN** the recognizer counts 8 candidates, 1 left out for its secret path, 2 set apart, none read with entries and 5 Unknown, listed as `not-utf8-text`, `object-read-refused`, `secret-detector-match`, `symbolic-link` and `unknown-extraction-class`
- **AND** the member holds no timeline, and neither the secret-matching directory, `node_modules`, `dist/` nor any line of the excluded bodies

#### Scenario: Changelog headings the value checks refuse

- **WHEN** a Markdown changelog's headings are a version heading of more than 256 characters and `## 2.0.0`, and a plain-text changelog's one heading holds a tab between its version and its date
- **THEN** the first file is Observed with `entries` 1 and `valuesLeftOut` 1 and a timeline of 2.0.0 alone whose `valuesLeftOut` is 1, the second is Observed with `entries` 0 and `valuesLeftOut` 1 and has no timeline
- **AND** the page states under the first file's timeline, opened by `Not established.`, that 1 more version heading of the file is left out, and the floor sentence that 2 version headings the value checks refuse are in no timeline here

#### Scenario: Release timeline page rendered

- **WHEN** a render holds the derived structure and a member whose timelines are `CHANGELOG.md`, with 1.1.0 dated 2019-02-15 quoted `## [1.1.0] - 2019-02-15 <b>`, 1.0.1 written 2018-13-01 and 1.0.0, and docs/HISTORY.rst with 0.9 undated, and whose one Unknown file is pkg/CHANGES.txt (`no-version-heading`)
- **THEN** `reference/timeline.html` holds the `CHANGELOG.md` timeline in the file's order, its entry `1.1.0, dated 2019-02-15, heading at line 5:` with its quote shown as `## [1.1.0] - 2019-02-15 &lt;b&gt;`, `Derived by Syzygy` and its evidence, the entry `1.0.1, dated 2018-13-01 as written, which is no calendar date`, the entry `0.9, undated`, the `Not established.` floor sentence, and the Unknown file's item with `data-unknown-reason="mapping-coverage-absent"`
- **AND** `contents.html` links the page after the docs-and-code page where that is published, `machine.json`'s `changelogTimeline` holds its page and the member's timelines, the page holds no script and no link to a changelog, and at 390 by 844 pixels a path, a heading and an Unknown file each wider than the screen wrap inside it with no sideways scroll

#### Scenario: Release timeline Unknown when the tree is not listed

- **WHEN** the pinned tree cannot be listed at a render
- **THEN** the member is `{"format", "state": "unknown", "why"}` and the page's section holds only its `Not established.` sentence naming the revision

#### Scenario: No release timeline page without the member

- **WHEN** a render holds no `changelogTimeline` member, or holds one and no derived structure, or is a provider-mode render
- **THEN** it publishes no `reference/timeline.html`, no link to it and no `changelogTimeline` member, and its bytes are those the replaced version renders; the provider golden's bytes are unchanged'''

OBSERVABLE_ADD = ' For the changelog timeline, record the render\'s `changelogTimeline` member, `reference/timeline.html` and `machine.json`\'s `changelogTimeline`.'
ORACLE_ADD = (' For the changelog timeline, fix each fixture\'s expected entries, versions, dates, lines, quotes, timelines and file dispositions as '
              'literals written from the fixture text, outside the recognizer code.')
FALSIFIER_ADD = (' For the changelog timeline: a line under a heading, a fenced line or an indented line is an entry; a heading whose whole text is '
                 'no version heading is an entry; a file with no version heading yields an empty timeline rather than Unknown; a vendored, '
                 'generated or secret-matching path is named or read; a body the screen excludes yields an entry; a date that is no calendar '
                 'date is given as one; an entry says a version was released; a timeline is reordered; or a render without the member changes '
                 'a byte.')


def banner(label: str) -> str:
    return (f'Candidate version {VERSION}. One MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces effective '
            f'{label}. It binds through its agent adoption row and the annotated tag `{TAG}`. It adds recognizer `changelog-heading` version '
            '1, the render\'s `changelogTimeline` member, the reference page `reference/timeline.html` and the machine view\'s '
            '`changelogTimeline` member, all in the operator-agent mode; it changes no finding, no gate, no other page of a render without '
            'the member, and no provider-mode byte.')


def line_end(text: str, prefix: str, add: str) -> str:
    lines = text.split('\n')
    hits = [i for i, line in enumerate(lines) if line.startswith(prefix)]
    assert len(hits) == 1, prefix
    lines[hits[0]] += add
    return '\n'.join(lines)


def build(prior: str, label: str) -> str:
    lines = prior.split('\n')
    assert lines[0].startswith('# '), 'predecessor title'
    lines[0] = NEW_TITLE
    banners = [i for i, line in enumerate(lines) if line.startswith('Candidate version ')]
    assert len(banners) == 1, 'predecessor banner'
    lines[banners[0]] = banner(label)
    at = [i for i, line in enumerate(lines) if line.startswith(ANCHOR)]
    assert len(at) == 1, 'docs-and-code page anchor'
    for k, paragraph in enumerate(PARAGRAPHS):
        lines[at[0] + 1 + 2 * k:at[0] + 1 + 2 * k] = ['', paragraph]
    spec = '\n'.join(lines)
    assert spec.endswith('\n') and not spec.endswith('\n\n') and spec.count(SCENARIO_ANCHOR) == 1, 'predecessor end'
    assert spec.rindex('\n#### Scenario: ') > spec.index(SCENARIO_ANCHOR), 'last scenario after the form line'
    spec = spec[:-1] + SCENARIOS + '\n'
    spec = line_end(spec, '- **Observable:**', OBSERVABLE_ADD)
    spec = line_end(spec, '- **Oracle:**', ORACLE_ADD)
    spec = line_end(spec, '- **Falsifier:**', FALSIFIER_ADD)
    return spec


if __name__ == '__main__':
    prior_path, label, out = pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3])
    spec = build(prior_path.read_text(encoding='utf-8'), label)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(spec, encoding='utf-8')
    print(f'wrote {out}: {len(spec.encode())} bytes')
