#!/usr/bin/env python3
"""syzygy-5dhm.77: build REQ-polaris-generation-034 version VERSION (the salience ranking) from the effective predecessor's bytes.

Usage: salience_build_spec.py <predecessor spec.md> <predecessor label> <out>
<predecessor label> is the banner's words for the predecessor, for example 'version 2.64 (the HTML figure kinds, syzygy-3efd.62, A-357)'. The
script replaces the title (line 1) and the banner (the one line starting 'Candidate version '), places three paragraphs immediately after
the release timeline page paragraph (the last reference page paragraph), seven scenarios immediately after the last scenario (the end of the file), and appends one sentence to
each of the oracle's Observable, Oracle and Falsifier lines. Every other byte is the predecessor's; removing these additions and restoring
the title and banner recovers it. Rebuilding as another version is a re-run with VERSION changed.
"""
import pathlib
import sys

VERSION = '2.80'
TAG = f'polaris-dossier-salience-v{VERSION}'

NEW_TITLE = '# Dossier salience ranking'
ANCHOR = 'Where a render holds both the derived structure and the member, it SHALL publish one reference page, `reference/timeline.html`'

FORMULA = ('score = 4 × inbound + 1 × bits(files) + 2 × bits(tests), where bits(n) is the number of binary digits of n and bits(0) is 0; '
           'a term that is Unknown adds nothing')
TIE_BREAK = 'ties go to the higher inbound count, then the larger file count, then the unit name in code-unit order'

PARAGRAPHS = [
    # The rule and its formula.
    f'From version {VERSION} each render in the operator-agent mode SHALL also compute a salience ranking: each top-level unit the '
    'derived structure lists, by rule `top-level-unit` version 1, scored by rule `salience-rank` version 1 over three signals Syzygy '
    'computes from the pinned tree alone, and ranked by that score. For a unit U, `inbound` is how many other top-level units hold a '
    'file with an import fact of outcome `edge` whose target lies under U, each such unit counted once however many facts join them: an '
    'import fact names its two units by the paths of their `package.json`, the top-level unit of such a path is its first segment, and a '
    'fact either of whose `package.json` lies at the root, or whose two paths share their first segment, counts nowhere, so an import '
    'between two packages under one top-level unit is not counted. `files` is the '
    'file count rule `top-level-unit` gives U where that fact is Observed. `tests` is how many test names the test-name recognizers read '
    'in files under U, listed or not, 0 where the render\'s test names have no row for U. The score is, in these words, which the code '
    f'publishes as a constant and the page prints: `{FORMULA}`. A term is `unknown` where its input is not established at this render: '
    '`inbound` where the rendered revision\'s check record holds no usable `importFacts` member or that member\'s `scanned` is 0, so that no '
    'import was read, `files` where no listed unit\'s count is '
    'Observed, and `tests` where the render\'s test names are `unknown`; an Unknown value is null, never 0 (VIS-2), and adds nothing to its '
    'score. A term is `partial` where some of its values are floors or Unknown: `inbound` whenever it is not `unknown`, since the import '
    'rules read TypeScript files alone and state no coverage over the tree\'s other files, so each inbound count is a floor; `files` where '
    'some listed unit\'s count is Unknown, its other counts staying exact; and `tests` where any test-name recognizer counts an Unknown '
    'file, a path left out for its secret or a name its value checks left out, or the test names count a unit they do not list, so each '
    'test-name count is a floor. '
    'Otherwise a term is `complete`. The order is total: by score, highest first, then, in these words, '
    f'{TIE_BREAK}; a value that is null sorts below every count. The rank is the 1-based position in that order. The ranking is Inferred: '
    'a rank says where this formula puts a unit, never that a unit matters or does not, and files at the root belong to no unit and have '
    'no row. The computation is a pure function of the derived structure, the `importFacts` member and the render\'s own test names: it '
    'reads no blob, calls no model and fetches nothing, and the same inputs give the same bytes.',
    # The member.
    'The render SHALL hold the result as the member `salience`, of format `polaris-dossier-salience/1`: `{"format", "state": "derived", '
    '"rule": {"rule": "salience-rank", "ruleVersion": 1}, "unitRule": {"rule": "top-level-unit", "ruleVersion": 1}, "label": "inferred", '
    '"formula", "tieBreak", "weights": {"inbound": 4, "files": 1, "tests": 2}, "terms": {"inbound": {"state", "importFactsSha256"}, '
    '"files": {"state"}, "tests": {"state"}}, "units", "unitsNotListed"}`, `formula` and `tieBreak` being the words above exactly, each '
    '`state` `complete`, `partial` or `unknown`, `importFactsSha256` the SHA-256 of the `importFacts` member\'s bytes as the render reads '
    'them, or null where the term is `unknown`, `units` one row `{"rank", "unit", "score", "inbound", "files", "tests"}` for each unit the '
    'derived structure lists, in rank order, and `unitsNotListed` the derived structure\'s own count of units it does not list, which are '
    'not ranked; or `{"format", "state": "unknown", "why"}` where the derived structure is not `derived` at this render. The render derives '
    'the member itself, from what it already holds; check does not write it, and no reader takes it from a stored record.',
    # The page and the machine view.
    'Where a render holds both the derived structure and the member, it SHALL publish one reference page, `reference/salience.html`, '
    'titled `Salience ranking`, linked in the reading order and on `contents.html` as the last of the items after the Sources page: after '
    'the computed maps, the test-names page, the rough-edges page, the docs-and-code page, the release timeline page and the cliffs page '
    'where those are published, and opening with a '
    'legend of its own: the view switch a map page\'s legend carries, and what `Derived by Syzygy` and `Not established.` mean there. Its '
    'section `<section id="salience" data-reading-level="1" data-topics="">` holds: a note naming the revision, the rule and its version, '
    'that the ranking is computed from the tree alone with no model and nothing fetched, rule `top-level-unit`, the three signals in words, '
    'that an import between two packages under one unit counts nowhere, '
    'that a rank says where the formula puts a unit and never that a unit matters or does not, that root files have no row, and that the '
    'ranking is Inferred; the line `Formula: <code>` the formula `</code>;` followed by the tie-break and a full stop; for each term that is '
    'not `complete`, in the order inbound, files, tests, a `Not established.` sentence marked `data-epistemic="unknown"`, with RFC2-24 '
    'reason `source-uncaptured-or-unreachable` where the term is `unknown`, saying that no such count is established and the term adds '
    'nothing to any score, and `mapping-coverage-absent` where it is `partial`, saying for `inbound` and `tests` that each such count is a '
    'floor and for `files` that some counts are Unknown and each adds nothing; and under '
    '`<h2>Ranking</h2>` a table with one row per listed unit in rank order and the column headers `Rank`, `Unit`, `Score`, `Units '
    'importing it`, `Files` and `Test names`, the unit named `<dir>/`, marked `Derived by Syzygy` and carrying in its DOM text its label '
    'Inferred, the rule and version, the revision and the sum that gives its score, each established term written as its weight times its '
    'value, and each Unknown one named as adding nothing, a null value shown as `Unknown` in a cell marked `data-epistemic="unknown"` '
    'with its term\'s RFC2-24 reason, never as 0, a value of a `partial` `inbound` or `tests` term shown as `at least <n>` in a cell '
    'marked `data-salience-floor="true"`, the caption saying how many units are ranked and how many the derived structure counts and '
    'does not list; or, where '
    'the derived structure lists no unit, the sentence `The derived structure names no top-level unit, so nothing is ranked.`. Nothing on '
    'the page is a link but the legend\'s view switch. Where the member is `unknown` the section holds only its heading and a `Not '
    'established.` sentence saying that how the top-level units at that revision rank is Unknown at this render because the derived '
    'structure is not established. `machine.json` SHALL carry, outside `reviewStatus`, a member `salience` holding `"page": '
    '"reference/salience.html"` and the member\'s own members exactly. A render without the member or the derived structure, and every '
    'provider-mode render, publishes no such page, link or member, so its bytes are those the replaced version renders.',
]

SCENARIO_ANCHOR = '\n\nForm: event-response.\n'
SCENARIOS = '''

#### Scenario: Salience ranked by the published formula

- **WHEN** a render's derived structure lists the units `cli`, `core`, `docs` and `web`, Observed with 3, 40, 9 and 20 files; its import facts, with 5 files scanned, hold `edge` facts from web/package.json and from web/sub/package.json to core/package.json, from cli/package.json to core/package.json and to web/package.json, from core/a/package.json to core/package.json and from the root `package.json` to docs/package.json, and a `same-unit` fact from docs/package.json to cli/package.json; and its test names count 12 names under `core`, 1 under `web` and 4 at the root
- **THEN** the member's `units` are, in order, `core` (rank 1, score 22, inbound 2, files 40, tests 12), `web` (2, 11, 1, 20, 1), `docs` (3, 4, 0, 9, 0) and `cli` (4, 2, 0, 3, 0)
- **AND** its `formula` and `tieBreak` are the requirement's words exactly, its `weights` are 4, 1 and 2, its `label` is `inferred`, and its `inbound` term is `partial`

#### Scenario: One import edge changes the order

- **WHEN** the one fact of the same render that runs from cli/package.json to web/package.json instead runs to docs/package.json, every other fact unchanged
- **THEN** the order is `core` (22), `docs` (8, inbound 1), `web` (7, inbound 0) and `cli` (2)

#### Scenario: Ties broken by inbound, files and name

- **WHEN** a derived structure lists units `a`, `b`, `c`, `d` and `e` with 1, 16, 2, 2 and 3 files, one `edge` fact runs from `d` to `a`, and no test name is read
- **THEN** the order is `a` (score 5, inbound 1), `b` (5, inbound 0), `e` (2, 3 files), `c` (2) and `d` (2)

#### Scenario: An Unknown term adds nothing and is never 0

- **WHEN** the rendered revision's check record holds no usable `importFacts` member and the test names are `unknown`, over the units of the first scenario
- **THEN** the terms `inbound` and `tests` are `unknown`, every unit's `inbound` and `tests` are null, the order is `core` (6), `web` (5), `docs` (4) and `cli` (2), and `importFactsSha256` is null
- **AND** where instead the import facts scanned no file, the `inbound` term is `unknown` in the same way and the order is `core` (14), `web` (7), `docs` (4) and `cli` (2); and where a unit's file count is Unknown, or a test-name recognizer counts an Unknown file or a name its value checks left out, that term is `partial`

#### Scenario: Salience page rendered

- **WHEN** a render holds the derived structure and a member whose `inbound` term is `partial`, whose `tests` term is `unknown`, and whose units are `core` (rank 1, score 14, inbound 2, files 40, tests null) and `a<b` (rank 2), with 3 units not listed
- **THEN** `reference/salience.html` holds the formula line, a `Not established.` sentence for `inbound` with `data-unknown-reason="mapping-coverage-absent"` and one for `tests` with `data-unknown-reason="source-uncaptured-or-unreachable"`, none for `files`, a caption naming 2 units ranked and 3 not listed, and the row of `core/` with `Derived by Syzygy`, the evidence `4 × 2 + 1 × bits(40) = 8 + 6 = 14; the test-name count is Unknown and adds nothing.`, an inbound cell `at least 2`, and a cell `Unknown` with `data-unknown-reason="source-uncaptured-or-unreachable"` in place of a test-name count
- **AND** the second unit is named `a&lt;b/`, `contents.html` links the page, `machine.json`'s `salience` holds its page and the member, and the page holds no script

#### Scenario: Salience Unknown without the derived structure

- **WHEN** the derived structure is not `derived` at a render
- **THEN** the member is `{"format", "state": "unknown", "why"}` and the page's section holds only its `Not established.` sentence naming the revision

#### Scenario: No salience page without the member

- **WHEN** a render holds no `salience` member, or holds one and no derived structure, or is a provider-mode render
- **THEN** it publishes no `reference/salience.html`, no link to it and no `salience` member, and its bytes are those the replaced version renders; the provider golden's bytes are unchanged'''

OBSERVABLE_ADD = ' For the salience ranking, record the render\'s `salience` member, `reference/salience.html` and `machine.json`\'s `salience`.'
ORACLE_ADD = (' For the salience ranking, fix each fixture\'s expected ranks, scores, term values and term states as literals computed by hand '
              'from the formula\'s words, outside the ranking code.')
FALSIFIER_ADD = (' For the salience ranking: a score differs from the published formula over its row\'s values; an Unknown term is counted as '
                 '0 or shown as 0; a floor is shown as an exact count; moving one import edge leaves an order unchanged that the formula changes; the page omits the formula or a '
                 'term\'s floor; the ranking reads a blob, calls a model or fetches anything; or a render without the member changes a byte.')


def banner(label: str) -> str:
    return (f'Candidate version {VERSION}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag `{TAG}`. '
            f'One MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces effective {label}. It adds rule `salience-rank` version 1, the '
            'render\'s `salience` member, the reference page `reference/salience.html` and the machine view\'s `salience` member, all in the '
            'operator-agent mode; it changes no finding, no gate, no other page of a render without the member, and no provider-mode byte.')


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
    assert len(at) == 1, 'release timeline page anchor'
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
