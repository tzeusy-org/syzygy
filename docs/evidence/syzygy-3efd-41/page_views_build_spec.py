#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 of version 2.74 (syzygy-3efd.41): a question on every figure, printed in its caption,
and a versioned page-view table saying which view each type of page owes.

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: page_views_build_spec.py <worktree> <out>.

1. No line of the requirement is amended in place.
2. Six paragraphs immediately after the paragraph that keeps a schema-v22 or earlier draft as version 2.66 checks and renders it (design
   D1 to D6): schema v24 and its three members; page-view table `polaris-dossier-page-views-v1`; the findings; the caption; brief v32;
   earlier schemas and the provider mode.
3. Eleven scenarios, last in the requirement.

Repaired after review R-VIEWS-SPEC-1 (design, "Review R-VIEWS-SPEC-1"): B1 and notes 2 to 9 and 12 in the text below, note 11 in the delta.
"""
import pathlib
import sys

V = '2.74'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
# Drafted over size and coverage 2.70 (A-366) at 753943173; rebuilt over example premise 2.71 (A-369) once it landed on main
# (92d17e615, 2026-11-30), then over declarative recognizers 2.72 (A-370) once it landed (72bd2086c), then over atlas pages 2.73
# (A-371) once it landed (68be24de5), all before review, by these four constants alone.
PREDECESSOR = 'openspec/changes/dossier-atlas-pages/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier atlas pages'
PRED_VERSION = '2.73'
PRED_NAME = 'atlas pages'
src = (W / PREDECESSOR).read_text(encoding='utf-8')
lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier page views: a question on every figure and the view each type of page owes'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that the "
            f"{PRED_NAME} version {PRED_VERSION} gave it. Draft schema v24 gives every diagram a required `question`, the one "
            "question the figure answers, which Syzygy prints in the figure's caption under its title, and every section and deep "
            "dive a required `pageType` from page-view table `polaris-dossier-page-views-v1`, which says which view each type of "
            "page owes: a building-block, runtime or deployment view, a sequence or swimlane for a workflow, a matrix for named "
            "alternatives, or none. Check refuses a page that owes a view and draws none, unless the page says why in "
            "`viewOmitted`; the overview's hero stays version 2.20's alone. `pageType` and `viewOmitted` are never published, and "
            "brief v32 asks for all three. A draft of schema v23 or earlier keeps its findings and its bytes. Every sentence and "
            "scenario of the predecessor is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned effective "
            "requirements are unchanged.")

TYPES = ('building-blocks', 'runtime', 'deployment', 'workflow', 'alternatives', 'narrative')

SCHEMA = (
    f'A draft in schema `polaris-dossier-local-draft-v24` (version {V}) is a schema-v23 draft in every respect but three members, '
    'which give every figure a question its reader sees and every page a type that says which view it owes. Each diagram SHALL '
    'carry `question`, the one question the figure answers, which Syzygy prints in the figure\'s caption (below). Each section and '
    'each deep dive SHALL carry `pageType`, the type of page it is, one of the six types of page-view table '
    '`polaris-dossier-page-views-v1` (below), and MAY carry `viewOmitted`, the author\'s reason that the page draws no figure of the '
    'view its type owes. Each of the three is a string. A `question` and a `viewOmitted` each hold 1 to 300 Unicode code points, at '
    'least one of which is not white space, the bound a figure plan entry\'s `question` takes (version 2.33), white space being '
    'U+0009 to U+000D and U+0020 and no other code point, so a no-break space is not white space, and wherever this version, a '
    'finding\'s detail or brief v32 bounds them it counts these code points, never UTF-16 code units or graphemes; a `pageType` is one of the '
    'table\'s six type names, exactly. The overview takes no page type: what the overview owes is its hero, which version 2.20 '
    'states, and the table states nothing of it. A diagram\'s `question` is its own and need not be the figure plan\'s: the plan '
    'stays the author\'s scaffolding, read by check alone, and the `question` is published. `pageType` and `viewOmitted` are the '
    'author\'s scaffolding too: check reads them for the findings below, and every other reader of the draft, the renderer, the '
    'review packet and the ledgers among them, is handed a v24 draft without them, as version 2.33 hands it a draft without its '
    'plan, so no page, no `machine.json` and no record Syzygy publishes carries either, and the bytes of every page of a v24 draft '
    'are the same whatever its `pageType` and `viewOmitted` members hold. Every rule this requirement and REQ-polaris-generation-035 '
    'state for a schema-v23 draft holds for a schema-v24 draft, the state figure, the figure plan, the running example, the analogy '
    'and reading depth among them; wherever such a rule names schema v23, alone or in a list of schemas, it SHALL read it as naming '
    'schema v24 too, and the v24 schema document admits every member the v23 document does, where and as it does, and the three '
    'members, each typed as a string and listed as required by none of the document\'s objects: `question` on each form a diagram '
    'takes (the graph, containment, sequence, swimlane and state forms and the forms of the four HTML figure kinds), and '
    '`pageType` and `viewOmitted` on the section object and the deep dive object, and on no other object, so that a `pageType` or '
    'a `viewOmitted` on the draft\'s root, its `hero`, a subsection or a Pole, or a `question` on any object but a diagram, stays a '
    '`schema` finding at its path, as a member a schema does not name is today; and so that the findings below, and not the schema '
    'check, report a member that is absent, out of its bound or not one of the table\'s types. A value of one of the '
    'three that is not a string is a `schema` finding at that member\'s path, as the schema check reports it today, and draws none '
    'of the findings below.'
)

TABLE = (
    f'Page-view table `polaris-dossier-page-views-v1` (version {V}) is data: six page types, each with the figure kinds a figure of '
    'the view that a page of that type owes may take. `building-blocks`, a page that explains the parts something is made of, owes '
    'a building-block view, a figure of kind `containment`, `boundary` or `dependency`. `runtime`, a page that explains what happens '
    'when the system runs, owes a runtime view, a figure of kind `flow`, `sequence`, `swimlane`, `state`, `lifecycle` or '
    '`state-machine`. `deployment`, a page that explains where the system runs, owes a deployment view, a figure of kind '
    '`placement`. `workflow`, a page that explains one workflow, owes a figure of kind `sequence` or `swimlane`, so each workflow '
    'given a page of its own has one. `alternatives`, a page that compares named alternatives, owes a figure of kind `matrix`. '
    '`narrative`, any other page, owes no view. A page in this table is a section or a deep dive of the draft, the place version '
    '2.33\'s figure plan names, never the file it renders in: several sections may render in one file (a Pole\'s page, or '
    '`index.html` where the draft has no `poles`), and a figure counts only for the section or deep dive its `home` names, so a '
    'figure homed on a sibling section or on the overview is not a page\'s view even where it renders in the same file. A section '
    'that a draft carrying `poles` lists in no Pole renders on no page (the reading ledger\'s unplaced unit) and owes no view, as '
    'a section whose disposition is not `produced` owes none. A page owes its view only where its own `disposition` is of kind `produced`, and '
    'it has its view exactly where the draft holds at least one diagram whose `home` names that page, `{"kind": "section", '
    '"target": <its id>}` for a section and `{"kind": "deep-dive", "target": <its id>}` for a deep dive, whose `kind` is one its '
    'type lists and whose `disposition` is of kind `produced`. A diagram\'s kind is read as the draft writes it, so `lifecycle` and '
    '`state-machine` are the old names version 2.67 keeps as graph kinds, and a graph of a v24 draft, which takes the model of '
    'version 2.24, is of the kind its diagram names whatever its `view` expands to. The table keeps `lifecycle` and '
    '`state-machine` so that a draft written with them is read as it writes them; brief v32 names `state` in their place, as brief '
    'v31 does (version 2.67), and asks for neither. A figure homed on another page, the overview '
    'among them, and a figure whose disposition is not `produced` are not the page\'s view. Which type a page is, whether its view '
    'answers what the page asks and whether an omission\'s reason holds are the author\'s to say, and no rule checks them. The six '
    'types, the kinds each lists and the words above are this table\'s; a change to any of them is a new table version, '
    '`polaris-dossier-page-views-v2` and on, and a change to this requirement, never an edit of the code alone.'
)

KINDS_LISTED = {
    'building-blocks': 'containment, boundary or dependency',
    'runtime': 'flow, sequence, swimlane, state, lifecycle or state-machine',
    'deployment': 'placement',
    'workflow': 'sequence or swimlane',
    'alternatives': 'matrix',
}

FINDINGS = (
    'For a v24 draft Syzygy SHALL report these repair findings, each with the literal detail given, `<diagram>` naming a diagram as '
    'version 2.5 names it and `<place>` naming a page as the figure-plan findings of version 2.33 name a place, `section <id>` or '
    '`deep dive <id>`. A finding of kind `figure-question` at `$.diagrams[<i>].question` for each diagram whose `question` is '
    'absent or is a string outside its bound, with the detail `` <diagram>: `question` is the one question the figure answers, 1 to '
    '300 code points and not white space alone ``. A finding of kind `page-view` at `$.sections[<i>].pageType` or '
    '`$.deepDives[<i>].pageType` for each page whose `pageType` is absent or is a string that names no type of the table, with the '
    'detail `` <place>: `pageType` is one of building-blocks, runtime, deployment, workflow, alternatives and narrative ``; and one '
    'at `$.sections[<i>].viewOmitted` or `$.deepDives[<i>].viewOmitted` for each `viewOmitted` that is a string outside its bound, '
    'with the detail `` <place>: `viewOmitted` says, in 1 to 300 code points and not white space alone, why the page has no figure '
    'of its view ``. A page whose `pageType` names a type of the table and whose `viewOmitted` is absent or a string within its '
    'bound is then read against the table, and draws at most one finding of kind `page-view` more. Where the page owes a view, has '
    'none and carries no `viewOmitted`, the finding is at its `pageType`, with the detail `` <place>: page type <type> owes a figure of '
    'kind <kinds>, produced and homed on it; draw one, or say why it has none in `viewOmitted` ``, `<type>` being the type\'s name '
    'and `<kinds>` the kinds its row lists, in the order the table lists them, joined by `, ` and with ` or ` before the last, a '
    'single kind written alone: '
    + '; '.join(f'`{kinds}` for `{t}`' for t, kinds in KINDS_LISTED.items())
    + '. Where the page carries `viewOmitted` and has its view, the finding is at its `viewOmitted`, with the detail `` <place>: the '
    'page draws the view its type owes; remove `viewOmitted` ``. Where the page carries `viewOmitted` and owes no view, being a '
    '`narrative` page, one whose disposition is not `produced` or a section no Pole lists, the finding is at its `viewOmitted`, with the detail `` <place>: '
    'the page owes no view; remove `viewOmitted` ``. A page that owes a view and has none but carries a `viewOmitted` within its '
    'bound draws no finding: that is the page\'s reasoned omission. Nor does a page draw the finding at its `pageType` for a missing '
    'view where a diagram that may be meant for it is malformed: where a diagram whose `home` names the page has a finding of kind '
    '`schema` or `figure-kind` at its path or below it, or where any diagram has a finding at its `home` or below it, so that the '
    'page it is meant for cannot be read, that diagram\'s own findings stand and the page draws no finding telling the author to '
    'draw a figure, since Syzygy does not guess whether the author drew the view; the page\'s other findings above stand. No detail '
    'of these findings quotes a `question`, a `viewOmitted` or any other text of the draft but an identity, a member\'s name and the '
    'table\'s literals. These findings come after every finding this requirement '
    'reported before this version but the identity screening of version 2.57, which stays last: the `figure-question` findings in '
    'diagram order, then the `page-view` findings, the sections\' in section order and then the deep dives\' in deep-dive order, a '
    'page\'s finding at its `pageType` before its finding at its `viewOmitted`. A draft with such a finding does not proceed to '
    'review until a resubmitted revision passes. In a draft of schema v23 or earlier Syzygy SHALL report a finding of kind '
    '`field-version` at `$.diagrams[<i>].question` for each diagram that carries `question`, with the detail `` <diagram>: '
    '`question` needs draft schema polaris-dossier-local-draft-v24 ``, and one at `$.sections[<i>].<member>` or '
    '`$.deepDives[<i>].<member>` for each of `pageType` and `viewOmitted` that a section or deep dive carries, with the detail '
    '`` <place>: `<member>` needs draft schema polaris-dossier-local-draft-v24 ``; each stands in place of the `schema` finding '
    'this requirement reported for that member before this version, and every other finding is kept. They come immediately after '
    'the `field-version` findings version 2.67 reports for the kind `state` and its members: the diagrams\' in diagram order, then '
    'the sections\' in section order, then the deep dives\' in deep-dive order, within a page `pageType` before `viewOmitted`.'
)

CAPTION = (
    'For a v24 draft, every figure Syzygy renders from a diagram of the draft, of whatever kind (a graph, containment, sequence, '
    'swimlane or state figure, or a `record`, `stack`, `timeline` or `matrix`) and wherever it renders it (the hero, a walk\'s '
    'figure and a figure that starts from a base map among them), SHALL hold its question in its caption: its `<figcaption>` holds, '
    'immediately after the title it holds today, `<span class="figure-question">`, the question and `</span>`, and nothing after '
    'them. The question is read as the diagram\'s title is: it passes the screen\'s secret detector first, as every string of the '
    'agent\'s that Syzygy renders does, and one the detector matches renders as `[withheld: a secret detector matches this text]`; '
    'where the title renders as `Withheld item`, because every element the diagram draws is withheld, the question renders as '
    '`Withheld item` too; and it is escaped as HTML text. So the question is part of the caption, and of the name the caption '
    'gives the drawing wherever the drawing is named by it (`aria-labelledby`). The question is the author\'s and no claim: it takes '
    'no mark, citation, anchor or entry in a claim list, and `machine.json` gains no member for it. Nothing else renders it: a '
    'notice standing in a figure\'s place, a zoom link, an `as shown in` link, the name index and the contents name a figure as they '
    'do today. For a v24 draft, every other figure Syzygy renders on the dossier\'s pages, none of which a diagram backs, SHALL hold '
    'a fixed question in Syzygy\'s words, in the same span, immediately after the text its caption holds today and with nothing '
    'after it: a code excerpt, verified or not, `What do these lines of the file say?`; the figure of the structure Syzygy derived '
    'from the pinned tree, `What does the repository hold at its top level?`; a computed map of the top-level directories, `What '
    'are the repository\'s top-level directories?`; a computed map of a place\'s packages and modules, `Which packages and modules '
    'does this place declare?`; and a computed map of a CI workflow\'s jobs, `Which jobs does this workflow run, and what does each '
    'need?`. Each is a literal of this version, no text of the draft or of the repository, and makes no claim. A figure of a draft '
    'of schema v23 or earlier, and every figure of the provider mode, holds no question, so the rule that every figure states the '
    'question it answers holds for a v24 draft alone. A page holding at least one caption with a question SHALL carry, once, '
    'immediately after the rules its figures\' kinds carry and before every other rule its figures and parts add, the rule '
    '`.figure-question{display:block;font-weight:normal;color:var(--muted)}`, and no other page carries it, so a page of a v24 draft '
    'that holds no figure, and every page of an earlier draft, keeps its bytes. Syzygy builds the caption from its fixed tags and escaped text alone, and a page on '
    'which one renders carries no script.'
)

BRIEF_PARAGRAPH = (
    'Give every diagram a `question`: the one question it answers, as a reader would ask it, in at most 300 code points. Syzygy '
    'prints it in the figure\'s caption, under its title; it may repeat the `figurePlan` question for the figure\'s place, which is '
    'never published. Give every section and deep dive a `pageType`, the type of page it is, from page-view table '
    '`polaris-dossier-page-views-v1`: `building-blocks`, the parts something is made of, owes a `containment`, `boundary` or '
    '`dependency` figure; `runtime`, what happens when it runs, a `flow`, `sequence`, `swimlane` or `state`; `deployment`, where it runs, a `placement`; `workflow`, one workflow, a `sequence` or `swimlane`; '
    '`alternatives`, named alternatives compared, a `matrix`; and `narrative`, any other page, none. The view a page owes is a '
    'produced diagram homed on that page. Where a page cannot draw it, say why in `viewOmitted`, in at most 300 code points. Check '
    'refuses a page that owes a view and has neither, and a `viewOmitted` on a page that draws its view or owes none. `pageType` and '
    '`viewOmitted` are never published; the overview has no page type and leads with its hero.'
)

BRIEF = (
    'Brief v32 SHALL issue schema v24; it is brief v31 changed only in its version line, its draft-schema line, which names schema '
    'v24 and that schema\'s digest, and one paragraph placed immediately after the state figure paragraph brief v31 carries, which '
    f'reads: "{BRIEF_PARAGRAPH}" Every statement above of what brief v31 carries, equals or differs by holds of brief v32 apart from '
    'those three differences, and brief v32 prints its readability heading and guidance as brief v31 prints them. The success '
    'report and the brief record SHALL name brief v32.'
)

EARLIER = (
    'A draft in schema v23 or earlier SHALL be checked and rendered exactly as this requirement checked and rendered it before '
    f'version {V}, the same findings and the same bytes of every page, of `machine.json` and of every record check writes, except '
    'that the `field-version` findings above stand in place of the `schema` findings for `question`, `pageType` and `viewOmitted` '
    'where such a draft carries any of them. The provider mode is unaffected: the provider stages\' closed draft schema gains no '
    'member, and the rendered bytes the provider golden pins do not change. The three members, their bounds, the table, the '
    'findings and their details, the caption, the fixed questions and the rule above are this version\'s, and a change to any of them is a change to '
    'this requirement.'
)

ANCHOR = 'A draft in schema v22 or earlier SHALL be checked and rendered exactly as version 2.66 checks and renders it'
at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at
k = at[0]
lines[k + 1:k + 1] = ['', SCHEMA, '', TABLE, '', FINDINGS, '', CAPTION, '', BRIEF, '', EARLIER]

OWES = 'produced and homed on it; draw one, or say why it has none in `viewOmitted`'
SCENARIOS = f'''
#### Scenario: Each page type owes its view

- **WHEN** a schema-v24 draft that otherwise passes check holds six produced sections, `s1` to `s6`, of `pageType` `building-blocks`, `runtime`, `deployment`, `workflow`, `alternatives` and `narrative`, each of `s1` to `s5` the home of one produced diagram, of kind `containment`, `sequence`, `placement`, `swimlane` and `matrix` in turn, and `s6` the home of none, every diagram carrying a `question`
- **THEN** check reports no finding of kind `page-view` and the draft proceeds to review
- **AND** where instead the diagram homed on `s1` is a `flow`, the one on `s3` a `dependency` and the one on `s5` a `record`, check reports, in this order, a finding of kind `page-view` at `$.sections[0].pageType` with the detail `` section s1: page type building-blocks owes a figure of kind containment, boundary or dependency, {OWES} ``, one at `$.sections[2].pageType` with the detail `` section s3: page type deployment owes a figure of kind placement, {OWES} `` and one at `$.sections[4].pageType` with the detail `` section s5: page type alternatives owes a figure of kind matrix, {OWES} ``, and none for `s2`, `s4` or `s6`

#### Scenario: A page without its view passes only with its reason

- **WHEN** a schema-v24 draft's produced section `run`, of `pageType` `runtime`, is the home of one `sequence` whose disposition is of kind `omitted`, its produced deep dive `deploy`, of `pageType` `deployment`, is the home of no diagram, and the overview is the home of a produced `placement`
- **THEN** check reports a finding of kind `page-view` at `$.sections[0].pageType` with the detail `` section run: page type runtime owes a figure of kind flow, sequence, swimlane, state, lifecycle or state-machine, {OWES} ``, then one at `$.deepDives[0].pageType` with the detail `` deep dive deploy: page type deployment owes a figure of kind placement, {OWES} ``
- **AND** where `run` carries the `viewOmitted` `The runtime order is not declared in the repository.` and `deploy` the `viewOmitted` `No deployment is declared in this repository.`, check reports no finding of kind `page-view`, and no page, `machine.json` or published record holds either sentence

#### Scenario: An omission the page does not need is refused

- **WHEN** a schema-v24 draft's produced section `a`, of `pageType` `runtime`, is the home of a produced `flow` and carries a `viewOmitted`; its produced section `b`, of `pageType` `narrative`, carries a `viewOmitted`; and its section `c`, of `pageType` `workflow` and of disposition `omitted`, is the home of no diagram and carries no `viewOmitted`
- **THEN** check reports a finding of kind `page-view` at `$.sections[0].viewOmitted` with the detail `` section a: the page draws the view its type owes; remove `viewOmitted` ``, then one at `$.sections[1].viewOmitted` with the detail `` section b: the page owes no view; remove `viewOmitted` ``, and none for `c`

#### Scenario: A page type, an omission or a question out of bounds is refused

- **WHEN** a schema-v24 draft's first section, `p1`, carries no `pageType`, its second, `p2`, the `pageType` `hero`, its third, `p3`, of `pageType` `runtime` and the home of no diagram, a `viewOmitted` of 301 Unicode code points, and its fourth, `p4`, of `pageType` `narrative`, a `viewOmitted` of three spaces; its first diagram, `d1`, carries no `question`, its second, `d2`, the `question` `""`, and its third, `d3`, the `question` `7`, a number
- **THEN** check reports, in this order after every other finding but the identity screening of version 2.57, a finding of kind `figure-question` at `$.diagrams[0].question` with the detail `` the diagram "d1": `question` is the one question the figure answers, 1 to 300 code points and not white space alone ``, one at `$.diagrams[1].question` naming `the diagram "d2"`, a finding of kind `page-view` at `$.sections[0].pageType` with the detail `` section p1: `pageType` is one of building-blocks, runtime, deployment, workflow, alternatives and narrative ``, one at `$.sections[1].pageType` naming `section p2`, one at `$.sections[2].viewOmitted` with the detail `` section p3: `viewOmitted` says, in 1 to 300 code points and not white space alone, why the page has no figure of its view `` and one at `$.sections[3].viewOmitted` naming `section p4`, and no other finding of kind `page-view` for any of the four
- **AND** `$.diagrams[2].question` is a `schema` finding and draws no finding of kind `figure-question`
- **AND** a `question` of 300 code points, one of which is not white space, and one that is a single no-break space (U+00A0) each draw no finding, and so does each as the `viewOmitted` of a produced section of `pageType` `runtime` that is the home of no diagram

#### Scenario: Every figure shows its question in its caption

- **WHEN** a schema-v24 draft that passes check holds, all produced and homed on one section, a `flow` whose `question` is `Which part calls <store> first?`, a `containment`, a `sequence`, a `state` and a `matrix`, each with a `question` of its own, and the draft is rendered in the operator-agent mode
- **THEN** each of the five figures' `<figcaption>` holds its title, then `<span class="figure-question">`, its question escaped as HTML text and `</span>`, and ends there, the flow's ending `<span class="figure-question">Which part calls &lt;store&gt; first?</span></figcaption>`
- **AND** the page holding them carries the rule `.figure-question{{display:block;font-weight:normal;color:var(--muted)}}` exactly once, a page of the same render that holds no figure carries it nowhere, and neither `machine.json`, a zoom link, an `as shown in` link, the name index nor the contents holds any of the five questions
- **AND** a verified code excerpt among the section's paragraphs ends its caption `<span class="figure-question">What do these lines of the file say?</span></figcaption>`, and the derived figure, where the render derives the pinned tree, ends its caption `<span class="figure-question">What does the repository hold at its top level?</span></figcaption>`

#### Scenario: A figure counts for its own page alone

- **WHEN** a schema-v24 draft that otherwise passes check divides its sections into one Pole listing the produced sections `a`, of `pageType` `runtime` and the home of no diagram, and `b`, of `pageType` `narrative` and the home of a produced `flow`, so that both render in the one Pole page, and holds a produced section `c`, of `pageType` `deployment`, that no Pole lists and that is the home of no diagram
- **THEN** check reports a finding of kind `page-view` at `$.sections[0].pageType` with the detail `` section a: page type runtime owes a figure of kind flow, sequence, swimlane, state, lifecycle or state-machine, {OWES} ``, and no finding of kind `page-view` for `b` or `c`

#### Scenario: A malformed diagram is never answered with a guess about its page

- **WHEN** a schema-v24 draft's produced section `run`, of `pageType` `runtime`, is the home of one diagram only, whose `kind` is `flowchart`, a kind no schema names; and, in a second draft, of none, a diagram's `home` instead naming the section `rnu`, which the draft does not hold
- **THEN** check reports, for each draft, that diagram's own finding, a `schema` finding at or below `$.diagrams[0]` for the first and an `unresolved-reference` finding at `$.diagrams[0].home.target` for the second, and no finding of kind `page-view` at `$.sections[0].pageType`

#### Scenario: A question a detector matches is withheld, and page scaffolding is never published

- **WHEN** a schema-v24 draft that passes check holds a produced figure whose `question` a secret detector matches, and the same draft is rendered a second time with a section's `pageType` changed from `runtime` to `narrative`, the section being the home of a produced `flow`, and a deep dive's `viewOmitted` reworded
- **THEN** the figure's caption holds `<span class="figure-question">[withheld: a secret detector matches this text]</span>` and no published byte holds the question
- **AND** the two renders' pages, `machine.json` and every record Syzygy publishes are byte for byte the same, and none of them holds a `pageType` or a `viewOmitted` value

#### Scenario: The overview owes its hero alone

- **WHEN** a schema-v24 draft that otherwise passes check names its hero and holds only sections and deep dives of `pageType` `narrative`
- **THEN** check reports no finding of kind `page-view`, and its `hero` findings are those version 2.20 states, with no further finding for the overview
- **AND** a produced `placement` homed on the overview is not the view of a `deployment` section, which draws the finding at its `pageType`

#### Scenario: Earlier schema keeps its bytes with the new members added

- **WHEN** a draft of schema v23 is checked and rendered, once as stored and once with a `question` added to its first diagram, `f`, and a `pageType` and a `viewOmitted` added to its first section, `s1`
- **THEN** the stored draft's findings and the bytes of every page, of `machine.json` and of every record check writes are those this requirement gave it before version {V}, with no finding of kind `figure-question` or `page-view`, and no page carries `figure-question`
- **AND** the draft with the members added gets, immediately after the `field-version` findings of version 2.67, a finding of kind `field-version` at `$.diagrams[0].question` with the detail `` the diagram "f": `question` needs draft schema polaris-dossier-local-draft-v24 ``, then one at `$.sections[0].pageType` with the detail `` section s1: `pageType` needs draft schema polaris-dossier-local-draft-v24 `` and one at `$.sections[0].viewOmitted` with the detail `` section s1: `viewOmitted` needs draft schema polaris-dossier-local-draft-v24 ``, each in place of the `schema` finding at that path, every other finding unchanged, and a provider-mode render's bytes equal those the provider golden pins

#### Scenario: Brief v32 asks for a question on each figure and a type on each page

- **WHEN** the agent brief is issued for an operator-agent run
- **THEN** the brief is `polaris-dossier-brief-v32`, issuing schema `polaris-dossier-local-draft-v24`, and equals brief v31 for the same run except its version line, its draft-schema line and one paragraph immediately after the state figure paragraph, which reads "{BRIEF_PARAGRAPH}"
'''
assert all(t in TABLE for t in TYPES)
text = '\n'.join(lines).rstrip('\n') + '\n' + SCENARIOS
out.write_text(text, encoding='utf-8')
print(out, text.count('\n#### Scenario:'))
