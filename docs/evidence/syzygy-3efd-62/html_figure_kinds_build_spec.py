#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 in which a figure may be one of four HTML kinds, a record layout, a stack, a
timeline or a comparison matrix, rendered as page text that reflows (syzygy-3efd.62).

Built from the hero Poles 2.59 bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: html_figure_kinds_build_spec.py <worktree> <out>.

1. Five paragraphs after the last paragraph of version 2.59's hero Poles (design.md D1 to D6): schema v20 and its four kinds; the
   findings; the render; brief v28; and the earlier schemas.
2. Seven scenarios, last in the requirement (design.md D7).
"""
import pathlib
import sys

V = '2.62'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
# The predecessor: its path, the start of its title line, its version and the name the preamble gives it.
PREDECESSOR = 'openspec/changes/dossier-hero-poles/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier hero Poles'
PRED_VERSION = '2.59'
PRED_NAME = 'hero Poles'
src = (W / PREDECESSOR).read_text(encoding='utf-8')

lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier HTML figure kinds: record layouts, stacks, timelines and comparison matrices as page text'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"{PRED_NAME} version {PRED_VERSION} gave it. Draft schema v20 lets a diagram be one of four HTML figure kinds, "
            "`record`, `stack`, `timeline` and `matrix`, each with its own elements, every one a claim as a node is. Check "
            "refuses a kind carrying another kind's members and a matrix row with a cell count other than its column count. "
            "Syzygy renders each as page text, never as a drawing: three ordered lists and a table whose header cells carry "
            "their scope, with no script, reflowing within the column at every width so no figure scrolls sideways. Brief "
            "v28 issues schema v20. Every other sentence and scenario of the predecessor is carried unchanged; the exact "
            "changes are in SEMANTIC-DELTA.md. Unmentioned effective requirements are unchanged.")

ANCHOR = 'In a draft of any schema from v10 to v18 Syzygy SHALL report a finding of kind `field-version` at `$.hero.regions`'
at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at

SCHEMA = (
    f'A draft in schema `polaris-dossier-local-draft-v20` (version {V}) is a schema-v19 draft in every respect but one: a '
    'diagram\'s `kind` MAY also be one of four HTML figure kinds, `record`, `stack`, `timeline` and `matrix`, each of '
    'which carries its own members in place of `nodes` and `edges`, every other member of a diagram (`id`, `title`, '
    '`home`, `kind`, `relationship` and `disposition`) unchanged, and none of which carries `view`. A `record` is the '
    'layout of one record, message, header or row: `fields`, 1 to 32, each `{"id", "label", "epistemic", "citations"}` '
    'as a node is, in the order the record lays them out, first to last; a field\'s size or offset, where the figure '
    'states one, is part of its label. A `stack` is a set of layers each resting on or serving the one below it: '
    '`layers`, 2 to 12, each as a node is, top first. A `timeline` is a set of events in the order they happen: '
    '`events`, 2 to 30, each `{"id", "when", "label", "epistemic", "citations"}`, first to last, `when` being a short '
    'label that names when the event happens, such as a date, a version or a phase (`2024-03`, `v2.0`), under every '
    'rule for an element\'s short label, with its findings at the event\'s path followed by `.when`. A `matrix` '
    'compares two to five things on one to twenty criteria: `columns`, 2 to 5, each as a node is, the things compared, '
    'left to right; and `rows`, 1 to 20, each `{"id", "label", "epistemic", "citations", "cells"}`, a criterion, top to '
    'bottom, whose `cells`, 2 to 5, each as a node is, state that criterion for each column, one cell to a column in '
    'column order. Wherever this requirement or REQ-polaris-generation-035 states a rule for a diagram\'s node, it '
    'holds for each field, layer, event, column, row and cell: each is a claim with its own identity, label, citations '
    'and marking, checked, screened, reviewed, withheld and listed in its figure\'s list of every component and '
    'relationship as a node is, and each appears once in the machine form; the screening of version 2.57 reads each '
    'one\'s `id` as an identity member. An event\'s `when` is part of its claim: it is screened, withheld and escaped '
    'with its label, and the fidelity review judges an event as read with its `when` and its place in the order, a '
    'field or a layer as read with its place in the order, and a cell as read with its row and its column. The order '
    'of each list is the agent\'s, stated by its order in the draft, and a claim its elements\' citations must support; '
    'Syzygy draws no arrow and adds no element, label or tally entry of its own. The four kinds are not graph kinds. '
    'So a hero (version 2.20), a walk\'s figure (version 2.40), a view (version 2.24), a base map (version 2.35), the '
    'zoom links (version 2.50), the regions (version 2.59) and every other rule this requirement states for one of the '
    'six graph kinds take none of them, as they take no sequence; and figure advice (version 2.33) and the '
    'graph-without-narrow-form advisory read none of them: such a figure belongs to no family, is never thin and '
    'never a duplicate, and raises no figure-advice entry or advisory. A figure plan entry (version 2.33) of a v20 draft MAY '
    'name `record`, `stack`, `timeline` or `matrix` as its `kind`, as it names any other kind. Every rule this requirement and '
    'REQ-polaris-generation-035 state for a schema-v19 draft holds for a schema-v20 draft; wherever such a rule names '
    'schema v19, alone or in a list of schemas, it SHALL read it as naming schema v20 too, and the v20 schema document '
    'admits every member the v19 document does, where and as it does, and each of the four kinds with its members.')

FINDINGS = (
    'For a v20 draft the `figure-kind` rule of version 2.5, as versions 2.23 and 2.24 amend it, SHALL read a `record` '
    'as taking `fields`, a `stack` as taking `layers`, a `timeline` as taking `events` and a `matrix` as taking '
    '`columns` and `rows`, each of the four as taking none of `nodes`, `edges`, `participants`, `messages`, `lanes`, '
    '`steps`, `groups` and `view` nor any member another of the four takes, and every other kind as taking none of '
    '`fields`, `layers`, `events`, `columns` and `rows`; it SHALL report its finding for each member a diagram carries '
    'that its kind does not take and for each member its kind requires that it lacks, as that version states. Syzygy '
    'SHALL also report a repair finding of kind `figure-matrix` at `$.diagrams[<i>].rows[<j>].cells` for each row of a '
    'matrix whose `cells` holds a number of cells other than the number of the matrix\'s `columns`, with the detail '
    '`` <diagram>: a row holds one cell for each column; this row holds <n> cells and the matrix <c> columns ``, '
    '`<diagram>` being the diagram\'s identity, or `$.diagrams[<index>]` where the diagram has no well-formed identity, '
    'and `<n>` and `<c>` the two counts; Syzygy computes it only for a matrix whose `columns` list and that row\'s '
    '`cells` list have no `schema` finding. A `fields`, `layers`, `events`, `columns`, `rows` or `cells` list whose '
    'count is outside its bounds above is a `schema` finding at that list, and every other schema fault is reported as '
    'it is today. The `figure-kind` findings stand in their place among the findings of version 2.5, and the '
    '`figure-matrix` findings follow every finding version 2.59 reports for the draft, in diagram order and, within a '
    'diagram, in row order. A draft with such a finding does not proceed to review until a resubmitted revision '
    'passes. In a draft of schema v19 or earlier Syzygy SHALL report a finding of kind `field-version` at '
    '`$.diagrams[<i>].kind` for a diagram whose kind is one of the four, with the detail `` <diagram>: the kind '
    '`<kind>` needs draft schema polaris-dossier-local-draft-v20 ``, and one at `$.diagrams[<i>].<member>` for each of '
    '`fields`, `layers`, `events`, `columns` and `rows` that a diagram carries, with the detail `` <diagram>: '
    '`<member>` needs draft schema polaris-dossier-local-draft-v20 ``, `<diagram>` as above; each stands in place of '
    'the `schema` finding version 2.59 reports at the same path, and every other finding version 2.59 reports for that '
    'draft is kept. These `field-version` findings follow, in diagram order and, within a diagram, the kind before its '
    'members in the order just listed, the `field-version` findings version 2.24 reports for `model` and `view`.')

RENDER = (
    f'From version {V} Syzygy SHALL render a produced figure of the four HTML kinds on the page and in the place that a '
    'graph figure with the same home takes, in a box of the same width, as a `<figure>` carrying '
    '`data-figure-kind="<kind>"` beside the attributes a graph figure on that page carries, version 2.3\'s '
    '`data-visual-provenance="curated"` among them, and the fragment identity a sequence figure carries. It holds, in '
    'order: its caption; its relationship line, whose eyebrow names its kind; its HTML form, in `<div '
    'class="figure-html">`; the legend of the line styles its form uses; its tally; and the collapsed list of every '
    'component and relationship. It holds no drawing, no `figure-forms` box, no phone form and no declarative source: '
    'the HTML form is the figure at every width, and its text is page text, which a reader can select and a screen '
    'reader reads in its order. In each form below `{m}` is an element\'s mark (`inferred` or `unknown`) and `{label}` '
    'its whole label, escaped as HTML text and never wrapped or cut by Syzygy, followed by ` ?` for an Unknown element, '
    'a withheld element\'s label being replaced by the same Syzygy words its item in the list carries; an event\'s '
    '`{when}` is its `when` escaped the same way, and a withheld event\'s `when` is not shown. A record\'s form is `<ol '
    'class="figure-record">` holding `<li class="{m}">{label}</li>` for each field in draft order; a stack\'s is `<ol '
    'class="figure-stack">` holding the same for each layer, top first; and a timeline\'s is `<ol '
    'class="figure-timeline">` holding `<li class="{m}"><span class="timeline-when">{when}</span> {label}</li>` for each '
    'event in draft order, a withheld event\'s item holding no `timeline-when` span. A matrix\'s form is a table, '
    'whose every part carries the ARIA role of its element so that the narrow form below keeps its semantics: `<table '
    'class="figure-matrix" role="table"><thead role="rowgroup"><tr role="row"><td role="cell"></td>`, then `<th '
    'scope="col" role="columnheader" class="{m}">{label}</th>` for each column, then `</tr></thead><tbody '
    'role="rowgroup">`, then for each row `<tr role="row"><th scope="row" role="rowheader" class="{m}">{label}</th>` '
    'followed for each of its cells by `<td role="cell" class="{m}"><span class="matrix-column" '
    'aria-hidden="true">{column}</span> {label}</td>` and by `</tr>`, and then `</tbody></table>`, `{column}` being the '
    'label of the cell\'s column as its header renders it. Its header cells carry their scope, so a screen reader '
    'announces each cell with its row\'s and its column\'s headers; the `matrix-column` text repeats the column\'s '
    'header for a sighted reader of the narrow form, and is hidden from assistive technology. No form carries an '
    'identity, citation, anchor or label token, because each element\'s claim is its entry in the list of every '
    'component and relationship. The tally is `{F} fields, as marked:`, `{L} layers, as marked:`, `{E} events, as '
    'marked:` or `{C} columns, {R} rows and {K} cells, as marked:`, each noun singular for a count of one, followed, as '
    'a graph figure\'s tally is, by ` {O} observed, {I} inferred, {U} unknown.` counted over its elements, each once. '
    'The collapsed list holds, for a record, a stack or a timeline, one `<ol>` with an item for each field, layer or '
    'event in draft order, an event\'s item text being `{when}: {label}`; and, for a matrix, a `<ul>` with an item for '
    'each column and then each row, in draft order, and an `<ol>` with an item for each cell, row by row, a cell\'s '
    'item text being `{row}, {column}: {label}`; each label as that list renders a node\'s. The stylesheet SHALL set '
    'each form\'s text at 13 px, draw each item, header cell and cell with a border solid, dashed or dotted by its '
    'mark, as the legend\'s line styles are, and wrap every text within the form\'s box (`overflow-wrap: anywhere`); it '
    'SHALL lay a record\'s fields out left to right, each a box, wrapping onto a further line where the box is too '
    'narrow for them all; a stack\'s layers as boxes of the box\'s full width, one under another; a timeline\'s events '
    'one under another beside a vertical rule, each `when` before its label; and a matrix as a table of fixed layout '
    'filling its box. By a container size query on the `figure-html` box, with no script, it SHALL show a matrix as '
    'that table, the `matrix-column` text not displayed, while the box is at least 480 px wide, and while it is '
    'narrower as one block per row, headed by the row\'s header, its cells one under another, each beginning with its '
    '`matrix-column` text, the head row clipped from view but kept for assistive technology; so no form scrolls '
    'sideways at any width of its box, a matrix showing its table at 1440 px, the column being 966, and its blocks at '
    '390 px, the column being 261. The rules for one kind\'s form SHALL be carried by a page on which a produced figure '
    'of that kind renders its form, and the rules every form shares (the `figure-html` box, its text size, wrapping '
    'and borders) by a page on which a produced figure of any of the four renders, and by no other page, so a page '
    'without such a figure keeps its bytes. Syzygy builds each form from its own fixed tags and escaped text alone: it '
    'holds no script, no `style` attribute, no event-handler attribute and no element or attribute but those named '
    'here, and a page on which one renders carries no script. Figure fit SHALL examine every produced figure of the '
    'four kinds and, at each viewport, SHALL take its HTML form, whose laid-out and drawn widths are C, since it fills '
    'its box and wraps, and whose text is 13 px, the size the stylesheet sets for it, so such a figure fits at 1440 and '
    'at 390 and has no entry, as a phone form has none; one whose form cannot be computed, as where the draft holds a '
    '`figure-kind` or `figure-matrix` finding for it or a count outside its bounds, is listed Unknown as any figure is. '
    'That an HTML form fits is a property of its construction, never a measure of a laid-out width. `machine.json`\'s '
    '`figureStructures` member SHALL also hold an entry for each figure of the four kinds rendered, in draft diagram '
    'order among the other entries, and SHALL be carried for a render holding at least one figure of the seven kinds '
    'that have entries and only then: `{"diagram", "kind": "record", "page", "fields": [<identity>, ...]}`, `{"diagram", '
    '"kind": "stack", "page", "layers": [<identity>, ...]}`, `{"diagram", "kind": "timeline", "page", "events": '
    '[<identity>, ...]}` and `{"diagram", "kind": "matrix", "page", "columns": [<identity>, ...], "rows": [{"id", '
    '"cells": [<identity>, ...]}, ...]}`, each list in draft order and none carrying `laidOutPx`, since an HTML form '
    'has no laid-out width; labels, `when` values, marks and citations stay in its claims, each element once. A figure '
    'of the four kinds is a figure for the reading ledger as any diagram is. The provider mode is unaffected: the '
    'provider stages\' closed draft schema gains no kind or member, and the rendered bytes the provider golden pins do '
    'not change.')

BRIEF = (
    'Brief v28 SHALL issue schema v20; it is brief v27 changed only in its version line, its draft-schema line, which names '
    'schema v20 and that schema\'s digest, and one paragraph placed immediately after the regions paragraph brief v27 '
    'carries, which reads: "A diagram\'s `kind` may also be `record`, `stack`, `timeline` or `matrix`. Syzygy renders '
    'these as page text, not as a drawing, so they reflow on a narrow screen. Each takes its own members in place of '
    '`nodes` and `edges`, and each of its elements has `id`, `label`, `epistemic` and `citations` as a node has. Use a '
    '`record` for the layout of one record, message, header or row: 1 to 32 `fields`, first to last, with any size or '
    'offset in the field\'s label. Use a `stack` for layers that each rest on or serve the one below: 2 to 12 '
    '`layers`, top first. Use a `timeline` for events in the order they happen: 2 to 30 `events`, first to last, each '
    'also with `when`, a short label such as `2024-03` or `v2.0`. Use a `matrix` to compare two to five things on one '
    'to twenty criteria: the things in `columns`, left to right, and the criteria in `rows`, top to bottom, each row '
    'with `cells`, one for each column in column order, each a claim with its own citations. The order of every list '
    'is a claim its elements\' citations must support. None of these kinds can be the hero or a walk\'s figure." '
    'Every statement above of what brief v27 carries, equals or differs by holds of brief v28 apart from those three '
    'differences. The success report and the brief record SHALL name brief v28.')

EARLIER = (
    f'A draft in schema v19 or earlier SHALL be checked and rendered exactly as version {PRED_VERSION} checks and renders '
    'it, the same findings and the same bytes of every page, of `machine.json` and of every record check writes, except '
    'for the `field-version` findings above in place of the `schema` findings at their paths; wherever this requirement '
    'says that a draft of an earlier schema is checked or rendered exactly as an earlier version checks or renders it, '
    'that exception holds too. Each diagram of the seven earlier kinds in a v20 draft SHALL be checked, laid out, '
    'measured for fit and rendered byte for byte as the same diagram in a v19 draft, except in the `figure-kind` '
    'findings about a member of the four kinds it carries; and a v20 draft with no diagram of the four kinds SHALL be '
    'checked and rendered exactly as the same draft in schema v19, apart from any byte that names the draft\'s schema '
    'or digest. No migration yields a v20 draft.')

lines[at[0] + 1:at[0] + 1] = ['', SCHEMA, '', FINDINGS, '', RENDER, '', BRIEF, '', EARLIER]
text = '\n'.join(lines)

assert text.endswith('\n'), 'the predecessor ends with a newline'
text = text + ('\n#### Scenario: Record, stack and timeline render as ordered lists\n\n'
    '- **WHEN** a v20 draft passes check whose section `s1` homes three produced figures: a `record` `header` whose fields '
    'are `magic (4 bytes)` and `length (2 bytes)`, both Inferred, and `flags`, Unknown; a `stack` `layers` whose layers '
    'are `CLI` and `Core`; and a `timeline` `history` whose events are `{"when": "v1.0", "label": "First release"}` and '
    '`{"when": "v2.0", "label": "Plugins"}`, all Inferred\n'
    '- **THEN** the section\'s page holds `<figure` elements carrying `data-figure-kind="record"`, `"stack"` and '
    '`"timeline"`, whose HTML forms are `<div class="figure-html"><ol class="figure-record"><li class="inferred">magic '
    '(4 bytes)</li><li class="inferred">length (2 bytes)</li><li class="unknown">flags ?</li></ol></div>`, `<div '
    'class="figure-html"><ol class="figure-stack"><li class="inferred">CLI</li><li class="inferred">Core</li></ol></div>` '
    'and `<div class="figure-html"><ol class="figure-timeline"><li class="inferred"><span '
    'class="timeline-when">v1.0</span> First release</li><li class="inferred"><span class="timeline-when">v2.0</span> '
    'Plugins</li></ol></div>`\n'
    '- **AND** the tallies read `3 fields, as marked: 0 observed, 2 inferred, 1 unknown.`, `2 layers, as marked: 0 '
    'observed, 2 inferred, 0 unknown.` and `2 events, as marked: 0 observed, 2 inferred, 0 unknown.`; no figure of '
    'the three holds an `<svg>`, a `figure-forms` box or a declarative source; the timeline\'s list holds the items '
    '`v1.0: First release` and `v2.0: Plugins`; `machine.json`\'s `figureStructures` holds `{"diagram": "header", '
    '"kind": "record", "page": <the page>, "fields": [<the three identities>]}` and the like entries for `layers` and '
    '`history`; and the page carries no script\n'
    '\n#### Scenario: A comparison matrix is a table with header cells\n\n'
    '- **WHEN** a v20 draft passes check with a produced `matrix` `stores` whose columns are `SQLite` and `Postgres` '
    'and whose one row, `Concurrent writers`, has the cells `One` and `Many`, all Inferred\n'
    '- **THEN** its HTML form is `<div class="figure-html"><table class="figure-matrix" role="table"><thead '
    'role="rowgroup"><tr role="row"><td role="cell"></td><th scope="col" role="columnheader" '
    'class="inferred">SQLite</th><th scope="col" role="columnheader" class="inferred">Postgres</th></tr></thead><tbody '
    'role="rowgroup"><tr role="row"><th scope="row" role="rowheader" class="inferred">Concurrent writers</th><td '
    'role="cell" class="inferred"><span class="matrix-column" aria-hidden="true">SQLite</span> One</td><td role="cell" '
    'class="inferred"><span class="matrix-column" aria-hidden="true">Postgres</span> Many</td></tr></tbody></table></div>`\n'
    '- **AND** its tally reads `2 columns, 1 row and 2 cells, as marked: 0 observed, 5 inferred, 0 unknown.`; its list '
    'holds the items `SQLite`, `Postgres` and `Concurrent writers` and then `Concurrent writers, SQLite: One` and '
    '`Concurrent writers, Postgres: Many`; and, in a browser, the accessibility tree names the cell `Many` a cell '
    'whose column header is `Postgres` and whose row header is `Concurrent writers`, at 1440 and at 390 px\n'
    '\n#### Scenario: HTML figures reflow with no sideways scroll\n\n'
    '- **WHEN** the dossier of the two scenarios above is opened in a browser 1440 and then 390 CSS pixels wide\n'
    '- **THEN** at each width no `figure-html` box and no page scrolls sideways (each box\'s scroll width is at most its '
    'client width), and every label and `when` of the four figures is text a reader can select\n'
    '- **AND** at 1440 px the matrix shows its table with its head row and no `matrix-column` text, and at 390 px it '
    'shows one block for its row, headed `Concurrent writers`, whose cells read `SQLite One` and `Postgres Many` one '
    'under the other; figure fit lists no entry for any of the four figures at either viewport\n'
    '\n#### Scenario: A matrix row with the wrong number of cells is refused\n\n'
    '- **WHEN** a v20 draft\'s matrix `stores`, at `$.diagrams[2]`, has three columns and its second row holds two cells\n'
    '- **THEN** check reports a finding of kind `figure-matrix` at `$.diagrams[2].rows[1].cells` with the detail '
    '`stores: a row holds one cell for each column; this row holds 2 cells and the matrix 3 columns`, and the draft does '
    'not proceed to review\n'
    '- **AND** a matrix with one column, or a row with six cells, draws a `schema` finding at that list and no '
    '`figure-matrix` finding for it\n'
    '\n#### Scenario: An HTML figure kind with another kind\'s members is refused\n\n'
    '- **WHEN** a v20 draft\'s diagram at `$.diagrams[0]` is a `record` that carries `nodes` and `edges` and no '
    '`fields`, and its diagram at `$.diagrams[1]` is a `flow` that carries `events`\n'
    '- **THEN** check reports `figure-kind` findings at `$.diagrams[0].nodes` and `$.diagrams[0].edges`, one at '
    '`$.diagrams[0]` naming `fields`, and one at `$.diagrams[1].events`, and no `schema` finding at those paths\n'
    '- **AND** a draft whose hero names a produced overview `timeline` draws the `hero` finding with the detail '
    '`` <identity>: the hero is a figure of a graph kind ``, and a walk whose `figure` names a `stack` the walk finding '
    'with the detail `` <identity>: a walk\'s figure is of a graph kind ``\n'
    '\n#### Scenario: HTML figure kinds in an earlier schema\n\n'
    '- **WHEN** a v19 draft\'s diagram `history`, at `$.diagrams[0]`, is a `timeline` that carries `events`\n'
    '- **THEN** check reports a finding of kind `field-version` at `$.diagrams[0].kind` with the detail `` history: the '
    'kind `timeline` needs draft schema polaris-dossier-local-draft-v20 `` and one at `$.diagrams[0].events` with the '
    'detail `` history: `events` needs draft schema polaris-dossier-local-draft-v20 ``, and no `schema` finding at either '
    'path\n'
    '- **AND** a v20 draft with no diagram of the four kinds renders every page and `machine.json` as the same draft in '
    'schema v19 renders them, apart from any byte that names the draft\'s schema or digest, and the provider golden\'s '
    'bytes are unchanged\n'
    '\n#### Scenario: Brief v28 offers the HTML figure kinds\n\n'
    '- **WHEN** a local-agent run writes its brief from version 2.62\n'
    '- **THEN** the brief is `polaris-dossier-brief-v28`, issuing schema `polaris-dossier-local-draft-v20`, and equals '
    'brief v27 for the same run except its version line, its draft-schema line and the one paragraph after the regions '
    'paragraph that names `record`, `stack`, `timeline` and `matrix`\n'
    '- **AND** the success report and the brief record name brief v28\n')

assert '2.NN' not in text
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding='utf-8')
print('ok', len(src.split('\n')), len(text.split('\n')), len(text.encode()) - len(src.encode()))
