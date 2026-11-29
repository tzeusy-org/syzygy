#!/usr/bin/env python3
"""syzygy-5dhm.78: build REQ-polaris-generation-034 version VERSION (top-unit coverage) from the effective predecessor's bytes.

Usage: top_units_build_spec.py <predecessor spec.md> <predecessor label> <out>
<predecessor label> is the banner's words for the predecessor, for example 'version 2.83 (the claim-ledger equality, syzygy-5dhm.35, A-361)'.
The script replaces the title (line 1) and the banner (the one line starting 'Candidate version '), places two paragraphs immediately
after the salience page paragraph, seven scenarios immediately after the last scenario (the end of the file), and appends one sentence
to each of the oracle's Observable, Oracle and Falsifier lines. Every other byte is the predecessor's; removing these additions and
restoring the title and banner recovers it. Rebuilding as another version, or over another predecessor, is a re-run with its arguments.
"""
import pathlib
import sys

VERSION = '2.84'
TAG = f'polaris-dossier-top-unit-coverage-v{VERSION}'

NEW_TITLE = '# Dossier top-unit coverage'
ANCHOR = 'Where a render holds both the derived structure and the member, it SHALL publish one reference page, `reference/salience.html`'

ADVICE_DETAIL = ('the unit `<unit>`, rank <rank> of the salience ranking (score <score>), is cited nowhere in the dossier\'s reading '
                 'content: where the dossier should explain it, cite a file under it; where it should not, list `<unit>` among discovery\'s '
                 'excluded paths with the reason')

PARAGRAPHS = [
    # The rule and check's advice.
    f'From version {VERSION} Syzygy SHALL also decide the coverage of the top-ranked units by rule `top-unit-coverage` version 1, a pure '
    'function of a draft and a salience ranking that reads no blob, calls no model and fetches nothing. The top units are the first 10 '
    'units of the ranking in rank order, or all of them where it ranks fewer. Each top unit is in exactly one state, decided in this order: '
    '`unknown` where the ranking measured none of its three terms, its `inbound`, `files` and `tests` all null, so that a unit the '
    'ranking cannot measure is never counted covered (VIS-2); `covered` where some citation in the draft\'s reading content, a citation '
    'under `introduction`, `sections`, `diagrams`, `deepDives` or `taskRoutes` (a v12 or later draft\'s views read in their expansion), '
    'names a path whose first segment is the unit, a Pole covering a unit through the sections it names; `declined` where the draft\'s '
    '`discovery` lists, among its `excluded` paths or else its `deferred` paths, the unit\'s name, with or without one trailing `/`, with a '
    'reason that is not blank, which is the author declining the unit with that reason; and `uncovered` otherwise. A citation in the '
    'understanding record, the discovery account, the clarifications, the open questions (`unresolved`) or the omission record covers '
    'nothing, and a path at the root names no unit. The draft schema has no atlas card at this version, so none is read. `syzygy dossier '
    'check` SHALL report, for a draft that parses, the member `topUnitAdvice` on its report only, never as a finding, in the outcome, the '
    'exit code, the stored check record or `steps.jsonl`, over the salience ranking rule `salience-rank` version 1 gives from what that '
    'check derived itself: the units of the tree it listed by rule `top-level-unit` version 1, each count Observed at that check, the '
    'import facts it derived, and test names it derives from the same tree by the render\'s test-name rules, each candidate file read '
    'alone through a pinned reader whose object bound is 1 MiB. The member is `{"state": "derived", "rule": {"id": "top-unit-coverage", '
    '"version": 1}, "note", "counts": {"top", "covered", "declined", "uncovered", "unknown"}, "terms": {"inbound", "files", "tests"}, '
    '"advisories", "unknownUnits"}`, `terms` holding the state of each of the ranking\'s three terms as that check derived them, so the '
    'author sees which counts are floors or Unknown, `advisories` '
    'holding, in rank order, one `{"unit", "rank", "detail"}` for each `uncovered` top unit and none for a `declined` or `unknown` one, so '
    f'that a unit the author declines is not advised again, each `detail` being, in these words: `{ADVICE_DETAIL}`; and `unknownUnits` '
    'the names of the `unknown` top units in rank order. Where the ranking is Unknown, or the coverage cannot be computed, the member is '
    '`{"state": "unknown", "why", "note"}` with the reason, never an empty list or a count of zero; the rule never throws, a failure to '
    'compute being that form with the reason `the top-unit coverage could not be computed (<error name>)`. A unit\'s name is a top-level directory '
    'that rule `top-level-unit` lists, which names no path a secret detector matches; a decline\'s reason is never reported.',
    # The review page.
    'Each render in the operator-agent mode SHALL state the same coverage, decided over its own `salience` member and the draft as it '
    'renders it, on the review page `review.html`, as the group `review-top-units` placed immediately after the fidelity review\'s '
    'group, headed `Coverage of the top-ranked units`, its note naming the rule and its version, the first 10 units of the salience '
    'ranking on the salience reference page, and that the coverage is Inferred, as the ranking is, and holding one item marked Inferred and titled '
    '`Top-unit coverage` whose text is, in these words, `<covered> of <the top units> <is|are> cited by the dossier\'s reading content; '
    '<declined> declined by the author, <uncovered> cited nowhere, <unknown> Unknown.`, where `<the top units>` is `the 10 top-ranked '
    'units` where the ranking ranks 10 or more and otherwise `the <n> ranked unit(s), fewer than 10,`, and `is` is used for a count of 1. '
    'Its details are, for each top unit in rank order, `<rank>. <unit>: ` followed by `cited by the reading content`, `declined by the '
    'author, among discovery\'s <excluded|deferred> paths`, `cited nowhere in the reading content` or `Unknown: the ranking measured none '
    'of its terms`; then, where the ranking\'s structure does not list some top-level directories, `<n> top-level directory was|directories '
    'were not listed, so the ranking could not place it|them`; then, where any of the ranking\'s three terms is `partial` or `unknown`, '
    '`A term of the ranking is partial or Unknown here, so a unit may rank lower than its full measure would put it`, which every render '
    'states while rule `salience-rank` version 1 gives the `inbound` term no `complete` state. A decline\'s reason '
    'is shown on the Discovery page, not here. Where the coverage is Unknown, because the member `salience` is `unknown` or the coverage '
    'could not be computed, the group holds instead one item marked Unknown, with RFC2-24 reason `missing-evidence`, titled `Top-unit '
    'coverage`, whose text is `Which top-ranked units this dossier cites is Unknown at this render: <reason>.`, the reason being `the '
    'salience ranking is Unknown (<why>)` or the failure\'s, never a count of zero. The group adds no page, link, script or '
    '`machine.json` member; every other group and page keeps its bytes, and a provider-mode render, which has no review page of this '
    'form, changes no byte. Check\'s ranking and the render\'s may differ where the render holds a count as Unknown that check Observed; '
    'each states the coverage over its own ranking.',
]

SCENARIO_ANCHOR = '\n\nForm: event-response.\n'
SCENARIOS = '''

#### Scenario: An uncovered top unit named in check's advice

- **WHEN** check lists a tree whose top-level units are `src` (3 files) and `docs` (2 files, no import into it and no test name), and a draft that parses cites `src/kestrel.c` in its sections and nothing under `docs` in its reading content
- **THEN** the report's `topUnitAdvice` is `derived`, its counts are `top` 2, `covered` 1, `declined` 0, `uncovered` 1 and `unknown` 0, its `terms` are `inbound` `unknown` (no `package.json`, so the import rules scan no file), `files` `complete` and `tests` `complete`, and its one advisory is `{"unit": "docs", "rank": 2, "detail": "the unit `docs`, rank 2 of the salience ranking (score 2), is cited nowhere in the dossier's reading content: where the dossier should explain it, cite a file under it; where it should not, list `docs` among discovery's excluded paths with the reason"}`
- **AND** the check's outcome and findings are those without the advice, and neither the stored check record nor `steps.jsonl` holds `topUnitAdvice`

#### Scenario: A declined unit not advised again

- **WHEN** the same draft also lists `{"path": "docs", "reason": "Notes for maintainers only."}` among its discovery's `excluded` paths
- **THEN** the advice's counts are `covered` 1, `declined` 1 and `uncovered` 0, and it holds no advisory
- **AND** a `deferred` entry `docs/` declines the unit alike, and an entry whose reason is blank declines nothing

#### Scenario: An unmeasured top unit is Unknown, never covered

- **WHEN** the ranking's units are `lit` (inbound 0, files 2, tests 1) and `dark` (inbound, files and tests all null), and the draft's sections cite `lit/b.ts` and `dark/a.ts`
- **THEN** `lit` is `covered` and `dark` is `unknown`, the counts are `covered` 1 and `unknown` 1, and check's advice names `dark` among `unknownUnits` and in no advisory

#### Scenario: Only the first ten units, and only the reading content

- **WHEN** the ranking holds twelve units and a draft cites one unit only in its understanding record, one only in an open question, one only in a clarification's evidence and one in a deep dive
- **THEN** the top units are the first ten in rank order, the units cited in the understanding record, the open question or the clarification are `uncovered`, and the one cited in the deep dive is `covered`

#### Scenario: Top-unit coverage on the review page

- **WHEN** an operator-agent render's `salience` ranks `a`, `b` and `c`, with 1 top-level directory not listed and a term `partial`, its draft cites `a/x.ts` in its sections and lists `b` among discovery's `deferred` paths with a reason
- **THEN** `review.html` holds, immediately after the fidelity review's group, the group `review-top-units` whose item reads `1 of the 3 ranked units, fewer than 10, is cited by the dossier's reading content; 1 declined by the author, 1 cited nowhere, 0 Unknown.`
- **AND** its details are `1. a: cited by the reading content`, `2. b: declined by the author, among discovery's deferred paths`, `3. c: cited nowhere in the reading content`, `1 top-level directory was not listed, so the ranking could not place it` and `A term of the ranking is partial or Unknown here, so a unit may rank lower than its full measure would put it`

#### Scenario: Top-unit coverage Unknown with the ranking

- **WHEN** the render's `salience` member is `unknown`, or check cannot list the tree
- **THEN** the review page's group holds one item marked Unknown whose text begins `Which top-ranked units this dossier cites is Unknown at this render:`, and check's `topUnitAdvice` is `{"state": "unknown", "why", "note"}`, never a count of zero

#### Scenario: No other byte changes

- **WHEN** a provider-mode render runs, or an operator-agent render is compared with the one the replaced version gives
- **THEN** the provider golden's bytes are unchanged, and the operator-agent render differs only in `review.html`'s new group; no page, link, script or `machine.json` member is added'''

OBSERVABLE_ADD = (' For the top-unit coverage, record check\'s `topUnitAdvice`, the stored check record and `steps.jsonl`, and `review.html`\'s '
                  '`review-top-units` group.')
ORACLE_ADD = (' For the top-unit coverage, fix each fixture\'s expected states, counts, advisories and page text as literals written from '
              'the requirement\'s words, outside the coverage code.')
FALSIFIER_ADD = (' For the top-unit coverage: an uncovered top unit is not advised; a declined unit is advised; a unit the ranking measured '
                 'no term of is counted covered; a citation outside the reading content covers a unit; an eleventh unit is counted; the '
                 'advice reaches a finding, the outcome or a stored record; the review page omits the count or shows an Unknown ranking '
                 'as a count; or a provider-mode byte changes.')


def banner(label: str) -> str:
    return (f'Candidate version {VERSION}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag `{TAG}`. '
            f'One MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces effective {label}. It adds rule '
            '`top-unit-coverage` version 1, check\'s `topUnitAdvice` report member and the review page\'s `review-top-units` group, all in '
            'the operator-agent mode; it changes no finding, no gate, no outcome, no other page and no provider-mode byte.')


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
    assert len(at) == 1, 'salience page anchor'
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
