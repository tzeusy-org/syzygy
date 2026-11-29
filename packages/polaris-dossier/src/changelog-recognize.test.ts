import { describe, expect, it } from 'vitest';
import { calendarDate, changelogFormOf, recognizeChangelog } from './changelog-recognize.js';

// syzygy-5dhm.47 (REQ-polaris-generation-034 version 2.61): recognizer changelog-heading v1 over three changelog forms. Each fixture is an
// array of lines, so a line number is its index plus one; expected entries are literals written from the fixture before the recognizer ran.

const body = (lines: readonly string[]): string => `${lines.join('\n')}\n`;
const rows = (text: string, form: 'markdown' | 'rst' | 'text') => recognizeChangelog(text, form).map((e) => [e.version, e.writtenDate, e.date, e.line, e.quote]);

describe('changelogFormOf: candidates by basename and extension', () => {
  it('names a form for each listed name and extension, in any case and at any depth', () => {
    expect(['CHANGELOG.md', 'docs/history.rst', 'NEWS', 'pkg/a/Changes.txt', 'RELEASE_NOTES.markdown', 'changelog', 'Release-Notes.MD', 'RELEASES.rst', 'ReleaseNotes.txt', 'HISTORY']
      .map(changelogFormOf)).toEqual(['markdown', 'rst', 'text', 'text', 'markdown', 'text', 'markdown', 'rst', 'text', 'text']);
  });

  it('names none for another name or extension', () => {
    for (const path of ['CHANGELOG.json', 'MYCHANGELOG.md', 'CHANGELOG.md.bak', 'changelog/1.2.md', 'NEWS.html', 'docs/changes.py', 'RELEASE NOTES.md', '.md'])
      expect(changelogFormOf(path), path).toBeUndefined();
  });
});

describe('recognizeChangelog: Markdown (Keep a Changelog and conventional-changelog headings)', () => {
  const MD = body([
    '# Changelog', //                                                    1: a heading that names no version
    'All notable changes to this project are documented here.', //      2
    '', //                                                               3
    '## [Unreleased]', //                                                4: no version
    '', //                                                               5
    '## [1.1.0] - 2019-02-15', //                                        6
    '### Added', //                                                      7
    '- Upgrading from 0.9.1 to 1.0.0 is easy', //                        8: a list line, never a heading
    '```', //                                                            9: a fence opens
    '## 0.5.0 - 2018-01-01', //                                         10: inside the fence
    '```', //                                                           11
    '## [1.0.0](https://github.com/o/r/compare/v0.9.0...v1.0.0) (2017-06-20)', // 12
    '', //                                                              13
    '## [0.0.5] - 2014-12-13 [YANKED] ##', //                           14: a yanked tag and a closing run
    '', //                                                              15
    'Release 0.0.4', //                                                 16: a setext heading after a blank line
    '=============', //                                                 17
    'A paragraph line', //                                              18
    '0.0.3', //                                                         19: setext text directly under a paragraph line
    '-----', //                                                         20
    '', //                                                              21
    '#### 0.0.2 \u2014 2013-13-01', //                                       22: a written date that is no calendar date
    '    ## 0.0.1', //                                                  23: indented four spaces, so code
    '##0.0.0', //                                                       24: no space after the run
  ]);

  it('takes each ATX and setext version heading outside fences, in file order', () => {
    expect(rows(MD, 'markdown')).toEqual([
      ['1.1.0', '2019-02-15', '2019-02-15', 6, '## [1.1.0] - 2019-02-15'],
      ['1.0.0', '2017-06-20', '2017-06-20', 12, '## [1.0.0](https://github.com/o/r/compare/v0.9.0...v1.0.0) (2017-06-20)'],
      ['0.0.5', '2014-12-13', '2014-12-13', 14, '## [0.0.5] - 2014-12-13 [YANKED] ##'],
      ['0.0.4', null, null, 16, 'Release 0.0.4'],
      ['0.0.3', null, null, 19, '0.0.3'],
      ['0.0.2', '2013-13-01', null, 22, '#### 0.0.2 \u2014 2013-13-01'],
    ]);
  });

  it('keeps a fence open to the end of the body when it never closes, and reads a tilde fence closed only by tildes', () => {
    expect(rows(body(['## 1.0.0', '~~~', '## 2.0.0', '```', '## 3.0.0', '~~~~', '## 4.0.0', '````', '## 5.0.0']), 'markdown').map((r) => r[0]))
      .toEqual(['1.0.0', '4.0.0']);
  });

  it('takes no setext heading whose text line is indented four spaces or more', () => {
    expect(recognizeChangelog('    9.9.9\n---\n\n1.0.0\n=====\n', 'markdown').map((e) => [e.version, e.line])).toEqual([['1.0.0', 4]]);
  });

  it('reads a backtick line whose info string holds a backtick as no fence', () => {
    expect(rows(body(['``` a`b', '## 1.0.0']), 'markdown').map((r) => r[0])).toEqual(['1.0.0']);
  });
});

describe('recognizeChangelog: reStructuredText (towncrier and section-title headings)', () => {
  const RST = body([
    '=========', //                                1: an overline
    'Changelog', //                                2: a title naming no version
    '=========', //                                3
    '', //                                         4
    'pytest 8.0.0 (2024-01-27)', //                5
    '=========================', //                6
    '', //                                         7
    'Bug Fixes', //                                8
    '---------', //                                9
    '', //                                        10
    '- Fixed 7.4.4 regression', //                11: a list line
    '', //                                        12
    'pytest 8.0.0rc2 (2024-01-17)', //            13
    '~~~~~~~~~~~~~~~~~~~~~~~~~~~~', //            14
    '', //                                        15
    '7.4.3 (2023-10-24)', //                      16: an underline shorter than the title
    '=====', //                                   17
    '', //                                        18
    '1.0 (June 3, 2010)', //                      19
    '^^^^^^^^^^^^^^^^^^', //                      20
    '', //                                        21
    '  0.9 (2009-01-01)', //                      22: an indented line is no title
    '  ----------------', //                      23
    '0.8.1 [security]', //                        24: a bracketed tag
    '+++++++++++++++++++', //                     25
  ]);

  it('takes no indented title over an underline that opens its line', () => {
    expect(recognizeChangelog('  9.9.9\n=======\n\n1.0.0\n=====\n', 'rst').map((e) => [e.version, e.line])).toEqual([['1.0.0', 4]]);
  });

  it('takes each section title naming a version, never a list line or a short underline', () => {
    expect(rows(RST, 'rst')).toEqual([
      ['8.0.0', '2024-01-27', '2024-01-27', 5, 'pytest 8.0.0 (2024-01-27)'],
      ['8.0.0rc2', '2024-01-17', '2024-01-17', 13, 'pytest 8.0.0rc2 (2024-01-17)'],
      ['1.0', 'June 3, 2010', '2010-06-03', 19, '1.0 (June 3, 2010)'],
      ['0.8.1', null, null, 24, '0.8.1 [security]'],
    ]);
  });
});

describe('recognizeChangelog: plain text (NEWS and History headings)', () => {
  const TEXT = body([
    'Version 2.1 (3 March 2021)', //              1
    '', //                                        2
    '  * Fixed 2.0.1 bug', //                     3: indented
    '2.0.1 / 2021-02-29', //                      4: no 29 February in 2021
    'Fixed 1.9 regression', //                    5: a version not making up the whole line
    '## v1.0.0', //                               6: an opening run of # is dropped, and so is v
    '\tv0.9.0', //                                7: a tab opens the line
    '1.2.3-beta.1+build.5: 2000-02-29', //        8: a leap day, a pre-release and build metadata
    '1', //                                       9: one component is no version
  ]);

  it('takes each line not indented whose whole text is a version heading', () => {
    expect(rows(TEXT, 'text')).toEqual([
      ['2.1', '3 March 2021', '2021-03-03', 1, 'Version 2.1 (3 March 2021)'],
      ['2.0.1', '2021-02-29', null, 4, '2.0.1 / 2021-02-29'],
      ['1.0.0', null, null, 6, '## v1.0.0'],
      ['1.2.3-beta.1+build.5', '2000-02-29', '2000-02-29', 8, '1.2.3-beta.1+build.5: 2000-02-29'],
    ]);
  });

  it('numbers lines under CRLF, CR and LF, and drops a byte-order mark from line 1', () => {
    expect(rows('\uFEFF1.0.0 (2020-01-01)\r\nx\r2.0.0\n3.0.0  \n', 'text')).toEqual([
      ['1.0.0', '2020-01-01', '2020-01-01', 1, '1.0.0 (2020-01-01)'],
      ['2.0.0', null, null, 3, '2.0.0'],
      ['3.0.0', null, null, 4, '3.0.0'],
    ]);
  });
});

describe('recognizeChangelog: a file that writes no version heading', () => {
  it('gives no entry in any form, for the caller to state Unknown', () => {
    const text = body(['# Changelog', '', 'No releases yet.', '', '## Unreleased', '- 1.0 is planned']);
    for (const form of ['markdown', 'rst', 'text'] as const) expect(recognizeChangelog(text, form), form).toEqual([]);
  });
});

describe('calendarDate', () => {
  it('normalizes the three forms and refuses a day the calendar lacks', () => {
    expect(['2024-02-29', '2023-02-29', '1900-02-29', '2000-02-29', 'December 31, 1999', '1 January 2000', '2024-00-10', '2024-04-31', 'Smarch 1, 2020', '0 May 2020']
      .map(calendarDate)).toEqual(['2024-02-29', null, null, '2000-02-29', '1999-12-31', '2000-01-01', null, null, null, null]);
  });
});
